param(
  [string]$Email,
  [string]$DisplayName,
  [string]$ExpectedAuthUserId,
  [switch]$HealthCheckOnly,
  [switch]$InspectLocalAdminState
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$supabaseCli = Join-Path $projectRoot "node_modules\.bin\supabase.cmd"
$postgresHelperPath = Join-Path $PSScriptRoot "local-postgres.mjs"
$configPath = Join-Path $projectRoot "supabase\config.jsonc"
$nodeExecutable = $null
$databaseConnectionString = $null
$serviceRoleKey = $null
$plainPassword = $null
$createdAuthUserId = $null
$profileVerified = $false

function Get-StatusVariables {
  # Capture both streams because the CLI may write informational status to stderr.
  $previousErrorActionPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    $lines = & $supabaseCli --workdir $projectRoot status --output env 2>&1
    $exitCode = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }

  if ($exitCode -ne 0) {
    $diagnostic = Get-SafeCliDiagnostic $lines
    if ([string]::IsNullOrWhiteSpace($diagnostic)) {
      $diagnostic = "The CLI returned no diagnostic output."
    }
    throw "Local Supabase status failed (exit code $exitCode). $diagnostic"
  }

  $variables = @{}
  foreach ($line in $lines) {
    if ("$line" -match "^([^=]+)=(.*)$") {
      $name = $matches[1]
      $value = $matches[2].Trim()
      if (
        ($value.StartsWith('"') -and $value.EndsWith('"')) -or
        ($value.StartsWith("'") -and $value.EndsWith("'"))
      ) {
        $value = $value.Substring(1, $value.Length - 2)
      }
      $variables[$name] = $value
    }
  }

  return $variables
}

function Get-SafeCliDiagnostic([object[]]$Output) {
  $text = ($Output | ForEach-Object { "$_" }) -join "`n"
  $text = [regex]::Replace(
    $text,
    "(?im)\b(SERVICE_ROLE_KEY|ANON_KEY|PUBLISHABLE_KEY|SECRET_KEY|JWT_SECRET|DB_URL|ACCESS_TOKEN|REFRESH_TOKEN)\s*=.*$",
    '$1=[REDACTED]'
  )
  $text = [regex]::Replace($text, "(?i)(Bearer\s+)\S+", '$1[REDACTED]')
  $text = [regex]::Replace(
    $text,
    "\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b",
    "[REDACTED JWT]"
  )

  foreach ($secret in @(
    $script:serviceRoleKey,
    $script:anonymousKey,
    $script:databaseConnectionString,
    $script:plainPassword,
    $script:accessToken,
    $script:refreshToken
  )) {
    if (-not [string]::IsNullOrEmpty($secret)) {
      $text = $text.Replace($secret, "[REDACTED]")
    }
  }

  return $text.Trim()
}

function Invoke-LocalDatabaseCommand(
  [string]$Operation,
  [hashtable]$Arguments = @{}
) {
  $previousConnectionString = $env:LOCAL_SUPABASE_DB_URL
  $previousOperation = $env:LOCAL_SUPABASE_DB_OPERATION
  $previousArguments = $env:LOCAL_SUPABASE_DB_ARGUMENTS
  $previousErrorActionPreference = $ErrorActionPreference
  try {
    $env:LOCAL_SUPABASE_DB_URL = $script:databaseConnectionString
    $env:LOCAL_SUPABASE_DB_OPERATION = $Operation
    $env:LOCAL_SUPABASE_DB_ARGUMENTS = ConvertTo-Json -InputObject $Arguments -Compress
    $ErrorActionPreference = "Continue"
    $output = & $nodeExecutable $postgresHelperPath 2>&1
    $exitCode = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $previousErrorActionPreference
    $env:LOCAL_SUPABASE_DB_URL = $previousConnectionString
    $env:LOCAL_SUPABASE_DB_OPERATION = $previousOperation
    $env:LOCAL_SUPABASE_DB_ARGUMENTS = $previousArguments
  }

  if ($exitCode -ne 0) {
    $diagnostic = Get-SafeCliDiagnostic $output
    if ([string]::IsNullOrWhiteSpace($diagnostic)) {
      $diagnostic = "The PostgreSQL helper returned no diagnostic output."
    }
    throw "The local PostgreSQL operation '$Operation' failed (exit code $exitCode): $diagnostic"
  }

  $text = ($output | ForEach-Object { "$_" }) -join "`n"
  try {
    $result = ConvertFrom-Json -InputObject $text -ErrorAction Stop
    $rowsProperty = $result.PSObject.Properties["rows"]
    if ($null -eq $rowsProperty) {
      throw "The helper response did not contain a rows array."
    }
    return [pscustomobject]@{ rows = @($rowsProperty.Value) }
  }
  catch {
    throw "The local PostgreSQL helper exited successfully but returned an invalid result."
  }
}

function Invoke-LocalAuthRequest(
  [string]$Method,
  [string]$Path,
  [object]$Body,
  [string]$AccessToken,
  [switch]$UseServiceRole
) {
  $headers = @{ apikey = $script:anonymousKey }
  if ($UseServiceRole) {
    $headers.apikey = $script:serviceRoleKey
    $headers.Authorization = "Bearer $script:serviceRoleKey"
  }
  elseif ($AccessToken) {
    $headers.Authorization = "Bearer $AccessToken"
  }

  $request = @{
    Uri         = "$script:apiUrl$Path"
    Method      = $Method
    Headers     = $headers
    ErrorAction = "Stop"
  }
  if ($null -ne $Body) {
    $request.ContentType = "application/json"
    $request.Body = ConvertTo-Json -InputObject $Body -Depth 8 -Compress
  }

  try {
    return Invoke-RestMethod @request
  }
  catch {
    $status = "unknown"
    if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
      $status = [int]$_.Exception.Response.StatusCode
    }
    throw "The local Auth API request failed (HTTP $status). Check the local stack and supplied account details."
  }
}

function Find-LocalAuthUser([string]$NormalizedEmail) {
  $page = 1
  $pageSize = 1000
  do {
    $users = Invoke-LocalAuthRequest `
      -Method "Get" `
      -Path "/auth/v1/admin/users?page=$page&per_page=$pageSize" `
      -Body $null `
      -UseServiceRole

    foreach ($user in $users.users) {
      if ($user.email -and $user.email.Trim().ToLowerInvariant() -eq $NormalizedEmail) {
        return $user
      }
    }
    $hasFullPage = $users.users.Count -eq $pageSize
    $page++
  } while ($hasFullPage)

  return $null
}

function Get-LocalProfileState([string]$UserId) {
  $result = Invoke-LocalDatabaseCommand "profile-state" @{ user_id = $UserId }
  if (-not $result.rows -or $result.rows.Count -ne 1) {
    throw "Could not verify the local Auth user and admin profile."
  }
  return $result.rows[0]
}

try {
  if (
    $ExpectedAuthUserId -and
    $ExpectedAuthUserId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  ) {
    throw "ExpectedAuthUserId must be a valid Auth user UUID."
  }
  if (-not (Test-Path -LiteralPath $supabaseCli)) {
    throw "Project-local Supabase CLI not found at node_modules\.bin\supabase.cmd."
  }
  if (-not (Test-Path -LiteralPath $postgresHelperPath)) {
    throw "The local PostgreSQL helper is missing."
  }
  if (-not (Test-Path -LiteralPath (Join-Path $projectRoot "node_modules\pg\package.json"))) {
    throw "The PostgreSQL client is missing. Run npm install from the project root."
  }
  if (-not (Test-Path -LiteralPath $configPath)) {
    throw "supabase\config.jsonc is missing; refusing to provision."
  }

  $nodeCommand = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue
  if (-not $nodeCommand) {
    $nodeCommand = Get-Command node -CommandType Application -ErrorAction SilentlyContinue
  }
  if (-not $nodeCommand) {
    throw "Node.js is required to run the local PostgreSQL helper."
  }
  $nodeExecutable = $nodeCommand.Source
  if (-not $nodeExecutable) {
    $nodeExecutable = $nodeCommand.Path
  }

  $configText = Get-Content -LiteralPath $configPath -Raw
  if ($configText -notmatch '"enable_signup"\s*:\s*false') {
    throw "Local public signup is not explicitly disabled in supabase\config.jsonc; refusing to provision."
  }

  $status = Get-StatusVariables
  if (
    -not $status.API_URL -or
    -not $status.ANON_KEY -or
    -not $status.SERVICE_ROLE_KEY -or
    -not $status.DB_URL
  ) {
    throw "Local Supabase status did not provide the required local Auth values."
  }
  $apiUri = [Uri]$status.API_URL
  if (
    $apiUri.Scheme -ne "http" -or
    $apiUri.Host -notin @("127.0.0.1", "localhost") -or
    $apiUri.Port -ne 54321
  ) {
    throw "The Supabase API URL is not the expected local loopback endpoint; refusing to provision."
  }
  $databaseUri = [Uri]$status.DB_URL
  if (
    $databaseUri.Scheme -notin @("postgres", "postgresql") -or
    $databaseUri.Host -notin @("127.0.0.1", "localhost") -or
    $databaseUri.Port -ne 54322
  ) {
    throw "The database URL is not the expected local loopback endpoint; refusing to connect."
  }

  $script:apiUrl = $apiUri.GetLeftPart([System.UriPartial]::Authority)
  $script:anonymousKey = $status.ANON_KEY
  $serviceRoleKey = $status.SERVICE_ROLE_KEY
  $script:serviceRoleKey = $serviceRoleKey
  $databaseConnectionString = $status.DB_URL
  $script:databaseConnectionString = $databaseConnectionString

  try {
    $authHealth = Invoke-WebRequest `
      -Uri "$script:apiUrl/auth/v1/health" `
      -TimeoutSec 5 `
      -UseBasicParsing `
      -ErrorAction Stop
  }
  catch {
    throw "The required local Auth service is unavailable at the loopback API URL."
  }
  if ([int]$authHealth.StatusCode -lt 200 -or [int]$authHealth.StatusCode -ge 300) {
    throw "The required local Auth service did not pass its health check."
  }

  $databaseHealth = Invoke-LocalDatabaseCommand "health"
  $databaseRows = @($databaseHealth.rows)
  $healthValue = $null
  if ($databaseRows.Count -ge 1 -and $null -ne $databaseRows[0]) {
    $healthColumn = $databaseRows[0].PSObject.Properties["local_database_ready"]
    if ($healthColumn) {
      $healthValue = "$($healthColumn.Value)"
    }
  }
  if (
    $databaseRows.Count -lt 1 -or
    $healthValue -ne "1"
  ) {
    $diagnostic = ConvertTo-Json -InputObject $databaseHealth -Depth 5 -Compress
    throw "The local database query succeeded but returned no row with local_database_ready=1. Result: $diagnostic"
  }
  Write-Host "PASS: Required local Auth and database services are available."
  if ($HealthCheckOnly) {
    Write-Host "PASS: Direct local PostgreSQL SELECT 1 succeeded."
    return
  }
  if ($InspectLocalAdminState) {
    $inspection = Invoke-LocalDatabaseCommand "inspect-admin-state"
    if (-not $inspection.rows -or $inspection.rows.Count -ne 1) {
      throw "The local administrator inspection returned an unexpected result."
    }

    $state = $inspection.rows[0]
    $requiredProperties = @(
      "auth_user_count",
      "admin_profile_count",
      "auth_users",
      "admin_profiles"
    )
    $hasRequiredProperties = $true
    foreach ($propertyName in $requiredProperties) {
      if (-not $state.PSObject.Properties[$propertyName]) {
        $hasRequiredProperties = $false
        break
      }
    }
    if (
      $null -eq $state.auth_user_count -or
      $null -eq $state.admin_profile_count -or
      -not $hasRequiredProperties
    ) {
      throw "The local administrator inspection response was incomplete."
    }

    Write-Output "Local Auth users: $($state.auth_user_count)"
    Write-Output "Local admin profiles: $($state.admin_profile_count)"
    Write-Output "Auth user to admin profile relationships:"
    $authUsers = @($state.auth_users)
    if ($authUsers.Count -eq 0) {
      Write-Output "  (no Auth users)"
    }
    foreach ($user in $authUsers) {
      $relationship = if ($user.has_admin_profile) {
        "admin profile: role=$($user.role), active=$($user.is_active)"
      }
      else {
        "NO ADMIN PROFILE"
      }
      Write-Output "  $($user.user_id) | $($user.email) | $relationship"
    }

    Write-Output "Admin profile to Auth user relationships:"
    $adminProfiles = @($state.admin_profiles)
    if ($adminProfiles.Count -eq 0) {
      Write-Output "  (no admin profiles)"
    }
    foreach ($profile in $adminProfiles) {
      Write-Output "  $($profile.user_id) | $($profile.email) | auth user exists=$($profile.auth_user_exists) | role=$($profile.role) | active=$($profile.is_active)"
    }
    Write-Output "Inspection is read-only; no Auth users or admin profiles were modified."
    return
  }

  if (-not $Email) {
    $Email = Read-Host "Email for the first local Master Admin"
  }
  try {
    $normalizedEmail = ([System.Net.Mail.MailAddress]$Email).Address.Trim().ToLowerInvariant()
  }
  catch {
    throw "Enter a valid email address."
  }
  if (-not $DisplayName) {
    $DisplayName = Read-Host "Display name"
  }
  if ([string]::IsNullOrWhiteSpace($DisplayName)) {
    throw "Display name cannot be empty."
  }

  $securePassword = Read-Host "Password for this local Auth account (12+ characters)" -AsSecureString
  $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  try {
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  }
  finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  }
  if ($plainPassword.Length -lt 12) {
    throw "Use a password with at least 12 characters."
  }

  $authUser = Find-LocalAuthUser $normalizedEmail
  $isExistingAuthUser = $null -ne $authUser
  if ($isExistingAuthUser) {
    $authUserId = "$($authUser.id)"
    if ($authUserId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
      throw "The local Auth API returned an invalid user ID."
    }
    if ($ExpectedAuthUserId -and $authUserId -ne $ExpectedAuthUserId) {
      throw "The Auth user ID did not match ExpectedAuthUserId; refusing to link a different account."
    }

    $existingState = Get-LocalProfileState $authUserId
    if ($existingState.profile) {
      if (
        $existingState.profile.user_id -ne $authUserId -or
        $existingState.profile.role -ne "master_admin" -or
        -not $existingState.profile.is_active
      ) {
        throw "This Auth user already has a non-Master or inactive admin profile. Refusing to change an existing administrator."
      }
      Write-Host "Found the already-provisioned active Master Admin profile; no profile changes are needed."
    }
    else {
      $confirmation = Read-Host "Existing local Auth user has no admin profile. Type '$normalizedEmail' to authorize assigning the Master Admin role to this account"
      if ($confirmation.Trim().ToLowerInvariant() -ne $normalizedEmail) {
        throw "Existing Auth account was not confirmed; no profile was created or role assigned."
      }
    }
  }
  else {
    if ($ExpectedAuthUserId) {
      throw "The expected existing local Auth user was not found; refusing to create another Auth user."
    }
    $authUser = Invoke-LocalAuthRequest `
      -Method "Post" `
      -Path "/auth/v1/admin/users" `
      -Body @{
        email         = $normalizedEmail
        password      = $plainPassword
        email_confirm = $true
        user_metadata = @{ display_name = $DisplayName }
      } `
      -UseServiceRole
    $authUserId = "$($authUser.id)"
    $createdAuthUserId = $authUserId
  }

  if ($authUser.email.Trim().ToLowerInvariant() -ne $normalizedEmail) {
    throw "The Auth user email did not match the requested local account."
  }
  if ($authUserId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
    throw "The local Auth API returned an invalid user ID."
  }

  $login = Invoke-LocalAuthRequest `
    -Method "Post" `
    -Path "/auth/v1/token?grant_type=password" `
    -Body @{ email = $normalizedEmail; password = $plainPassword }
  if (-not $login.access_token -or $login.user.id -ne $authUserId) {
    throw "Local password login did not return the selected Auth user."
  }
  $script:accessToken = $login.access_token
  $script:refreshToken = $login.refresh_token
  Write-Host "PASS: Local Supabase Auth password login succeeded for the selected user."

  $stateBeforeInsert = Get-LocalProfileState $authUserId
  if (-not $stateBeforeInsert.auth_user_exists) {
    throw "The Auth user ID does not exist in the local auth.users table."
  }
  if (-not $stateBeforeInsert.profile) {
    $null = Invoke-LocalDatabaseCommand "create-master-profile" @{
      user_id = $authUserId
      display_name = $DisplayName
    }
  }

  $verifiedState = Get-LocalProfileState $authUserId
  if (
    -not $verifiedState.auth_user_exists -or
    -not $verifiedState.profile -or
    $verifiedState.profile.user_id -ne $authUserId -or
    $verifiedState.profile.role -ne "master_admin" -or
    -not $verifiedState.profile.is_active
  ) {
    throw "Master Admin profile verification failed. The script will not alter an existing conflicting profile."
  }
  $profileVerified = $true
  Write-Host "PASS: Auth user ID matches the active admin_profiles Master Admin user_id."

  $profileResponse = Invoke-LocalAuthRequest `
    -Method "Get" `
    -Path "/rest/v1/admin_profiles?user_id=eq.$authUserId&select=user_id,role,is_active" `
    -Body $null `
    -AccessToken $login.access_token
  if (
    $profileResponse.Count -ne 1 -or
    $profileResponse[0].user_id -ne $authUserId -or
    $profileResponse[0].role -ne "master_admin" -or
    -not $profileResponse[0].is_active
  ) {
    throw "Authenticated RLS read of the Master Admin profile failed."
  }
  Write-Host "PASS: Authenticated Data API request passed admin_profiles RLS for the Master Admin."

  $allProfiles = Invoke-LocalAuthRequest `
    -Method "Get" `
    -Path "/rest/v1/admin_profiles?select=user_id,role&limit=1000" `
    -Body $null `
    -AccessToken $login.access_token
  if (-not ($allProfiles | Where-Object { $_.user_id -eq $authUserId -and $_.role -eq "master_admin" })) {
    throw "Master Admin profile visibility check failed."
  }
  Write-Host "PASS: Master Admin can read administrator profiles through the authenticated Data API."
  Write-Host "Provisioning and essential local Auth/RLS checks completed."
}
catch {
  if ($createdAuthUserId -and -not $profileVerified) {
    try {
      $rollbackState = Get-LocalProfileState $createdAuthUserId
      if ($rollbackState.auth_user_exists -and -not $rollbackState.profile) {
        $null = Invoke-LocalAuthRequest `
          -Method "Delete" `
          -Path "/auth/v1/admin/users/$createdAuthUserId" `
          -Body $null `
          -UseServiceRole
        Write-Warning "Provisioning did not create an admin profile; the Auth user created in this run was removed."
      }
      elseif ($rollbackState.profile) {
        Write-Warning "A profile now exists for the Auth user; it was left unchanged. Verify its role before retrying."
      }
    }
    catch {
      Write-Warning "Could not safely remove the new Auth user. No database rows were deleted; rerun this script to complete or inspect the local profile."
    }
  }
  throw
}
finally {
  $plainPassword = $null
  if ($securePassword) {
    $securePassword.Dispose()
  }
  $securePassword = $null
  $login = $null
  $status = $null
  $serviceRoleKey = $null
  $script:serviceRoleKey = $null
  $script:anonymousKey = $null
  $script:databaseConnectionString = $null
  $databaseConnectionString = $null
  $script:plainPassword = $null
  $script:accessToken = $null
  $script:refreshToken = $null
}
