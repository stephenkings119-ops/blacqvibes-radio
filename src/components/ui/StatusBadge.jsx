function StatusBadge({ children, className = "", status = "neutral" }) {
  const classes = ["status-badge", `status-badge--${status}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <span aria-live="polite" className={classes} role="status">
      <span aria-hidden="true" className="status-badge__dot" />
      <span className="status-badge__text">{children}</span>
    </span>
  );
}

export default StatusBadge;
