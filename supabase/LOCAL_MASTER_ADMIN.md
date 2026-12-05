# Local first Master Admin setup

This procedure provisions only the local Supabase stack. It does not use a
linked project or enable public sign-up.

## Requirements

- Windows PowerShell
- Docker Desktop running
- The project-local Supabase CLI installed with `npm install`
- The local Supabase stack running

The local configuration must keep `auth.enable_signup` set to `false`.

## Provision the first Master Admin

From the project root, run:

```powershell
.\node_modules\.bin\supabase.cmd start
.\scripts\provision-local-master-admin.ps1
```

The script asks for the administrator email and display name, then prompts for
a password using PowerShell's secure input. Use a unique password with at least
12 characters. Do not put a password or key in a command, source file, or
frontend environment variable.

The script obtains the local Auth Admin key from `supabase status` into process
memory only. Status output is captured privately; status messages for optional
services are ignored. The script refuses to proceed unless the API URL is
exactly the local loopback endpoint at port `54321`, Auth health responds, the
local database passes a read-only query, public signup is disabled, and the
project-local CLI is available. Auth user creation uses the local Auth Admin
API. The database operation uses `supabase db query` without `--remote`, which
targets the local stack.

Only the local API/Auth and database are required for provisioning and its
verification. Realtime, Studio, Inbucket, Imgproxy, Edge Runtime, Analytics,
Vector, and the Pooler may remain stopped.

The database insert uses the existing schema:

```sql
public.admin_profiles(user_id, role, is_active, display_name)
```

`user_id` is the UUID returned by Supabase Auth and references
`auth.users(id)`. The insert is conflict-safe and does not change an existing
administrator profile. If an Auth user already exists but has no admin profile,
the script requires the operator to type the full email before linking it. An
existing Normal Admin or inactive profile is never promoted or modified by this
bootstrap procedure.

The script then signs in through local Auth and checks the authenticated
Data API can read the active Master Admin profile under the existing RLS rules.
It also verifies that the Master Admin can read administrator profiles. It
does not create or delete test rows.

## Sign in

Start the website locally and open `/admin` on its local Vite origin. Use the
email and password entered during provisioning. The dashboard authenticates
with the publishable key; the service-role key remains confined to the local
operator script process and is never added to browser code or `.env.local`.

## Re-run safely

Running the script again for the same email reuses the local Auth identity and
does not create a second `admin_profiles` row. It verifies the existing
Master Admin profile and tests password login again. It refuses to alter an
existing Normal Admin, inactive profile, or unconfirmed pre-existing Auth
account.

To confirm signup remains disabled without displaying any keys:

```powershell
Select-String -Path .\supabase\config.jsonc -Pattern '"enable_signup"\s*:\s*false'
```

Never use `supabase link`, `supabase db push`, `supabase db reset`, `--remote`,
or `--linked` for this procedure.
