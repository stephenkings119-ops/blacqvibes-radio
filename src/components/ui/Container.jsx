function Container({ as: Element = "div", children, className = "", ...props }) {
  const classes = ["container", className].filter(Boolean).join(" ");

  return (
    <Element className={classes} {...props}>
      {children}
    </Element>
  );
}

export default Container;
