function ContentLoading({ className = "" }) {
  return (
    <p
      aria-live="polite"
      className={`content-state ${className}`.trim()}
      role="status"
    >
      Loading content…
    </p>
  );
}

function ContentError({ className = "", onRetry }) {
  return (
    <div
      className={`content-state content-state--error ${className}`.trim()}
      role="alert"
    >
      <p>Content could not be loaded. Please try again.</p>
      <button className="content-state__retry" onClick={onRetry} type="button">
        RETRY
      </button>
    </div>
  );
}

export { ContentError, ContentLoading };
