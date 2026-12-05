function SectionHeading({
  as = "h2",
  align = "left",
  className = "",
  description,
  eyebrow,
  title,
}) {
  const Heading = as;
  const classes = ["section-heading", `section-heading--${align}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes}>
      {eyebrow && <span className="section-heading__eyebrow">{eyebrow}</span>}
      <Heading className="section-heading__title">{title}</Heading>
      {description && (
        <p className="section-heading__description">{description}</p>
      )}
    </div>
  );
}

export default SectionHeading;
