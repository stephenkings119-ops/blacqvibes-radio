import { useRef, useState } from "react";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import SectionHeading from "../../components/ui/SectionHeading";
import SocialIcon from "../../components/ui/SocialIcon.jsx";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import { getContactPageContent } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import {
  validateContactMessage,
} from "./contactSubmission";
import { submitContactMessage } from "./contactApi";
import "./contact-page.css";

const initialFormValues = {
  name: "",
  email: "",
  enquiryType: "",
  message: "",
};

function ContactPage() {
  const { contact, socialLinks } = useSiteSettings();
  const [values, setValues] = useState(initialFormValues);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const submissionKeyRef = useRef(crypto.randomUUID());
  const { data: content, error, isLoading, retry } =
    useContentQuery(getContactPageContent);

  function handleChange(event) {
    const { name, value } = event.currentTarget;
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
    setFeedback(null);
    setSubmitted(false);
    submissionKeyRef.current = crypto.randomUUID();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting || submitted) return;

    const nextErrors = validateContactMessage(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFeedback({
        type: "error",
        message: "Please review the highlighted fields before continuing.",
      });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);
    try {
      await submitContactMessage({
        name: values.name.trim(),
        email: values.email.trim(),
        enquiryType: values.enquiryType,
        message: values.message.trim(),
      }, submissionKeyRef.current);
      setSubmitted(true);
      setFeedback({ type: "success", message: "Your message has been received. Thank you for contacting BlacqVibes Radio." });
      setValues(initialFormValues);
      submissionKeyRef.current = crypto.randomUUID();
    } catch (submitError) {
      setFeedback({ type: "error", message: submitError.message || "Your message could not be sent. Please try again." });
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading || error || !content) {
    return (
      <div className="contact-page">
        <section className="contact-section">
          <Container className="contact-section__inner">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  return (
    <div className="contact-page">
      <section aria-labelledby="contact-hero-title" className="contact-hero">
        <Container className="contact-hero__inner">
          <p className="contact-hero__eyebrow">{content.hero.eyebrow}</p>
          <h1 className="contact-hero__title" id="contact-hero-title">
            {content.hero.title}
            <span>{content.hero.accent}</span>
          </h1>
          <p className="contact-hero__description">
            {content.hero.description}
          </p>
          <a className="contact-hero__link" href="#contact-details">
            REACH THE STATION <span aria-hidden="true">↓</span>
          </a>
        </Container>
      </section>

      <section
        aria-labelledby="contact-details-title"
        className="contact-section contact-section--details"
        id="contact-details"
      >
        <Container className="contact-details">
          <div className="contact-details__intro">
            <SectionHeading
              eyebrow={content.information.eyebrow}
              title={
                <span id="contact-details-title">
                  {content.information.title}
                </span>
              }
              description={content.information.description}
            />
            <div className="contact-channels">
              {contact.email.href && <a className="contact-channel" href={contact.email.href}>
                <span className="contact-channel__label">EMAIL</span>
                <span className="contact-channel__value">
                  {contact.email.label}
                </span>
                <span aria-hidden="true" className="contact-channel__arrow">
                  ↗
                </span>
              </a>}
              {contact.whatsapp.href && <a
                className="contact-channel"
                href={contact.whatsapp.href}
                rel="noreferrer"
                target="_blank"
              >
                <span className="contact-channel__label">WHATSAPP</span>
                <span className="contact-channel__value">
                  {contact.whatsapp.label}
                </span>
                <span aria-hidden="true" className="contact-channel__arrow">
                  ↗
                </span>
              </a>}
            </div>
            <div className="contact-social">
              <span className="contact-social__label">FOLLOW THE FREQUENCY</span>
              <nav aria-label="Contact social media">
                {socialLinks.map(({ href, label, platform }) => (
                  <a
                    aria-label={`${label} (opens in a new tab)`}
                    href={href}
                    key={`${platform}-${href}-${label}`}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    <SocialIcon platform={platform} />
                    <span>{label}</span> <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </nav>
            </div>
          </div>

          <section aria-labelledby="contact-form-title" className="contact-form-panel">
            <SectionHeading
              eyebrow={content.form.eyebrow}
              title={
                <span id="contact-form-title">{content.form.title}</span>
              }
              description={content.form.description}
            />
            <form className="contact-form" noValidate onSubmit={handleSubmit}>
              <div className="contact-form__grid">
                <label className="contact-field" htmlFor="contact-name">
                  <span>NAME</span>
                  <input
                    autoComplete="name"
                    aria-describedby={errors.name ? "contact-name-error" : undefined}
                    aria-invalid={Boolean(errors.name)}
                    id="contact-name"
                    maxLength={160}
                    name="name"
                    onChange={handleChange}
                    required
                    value={values.name}
                  />
                  {errors.name && (
                    <span className="contact-field__error" id="contact-name-error">
                      {errors.name}
                    </span>
                  )}
                </label>

                <label className="contact-field" htmlFor="contact-email">
                  <span>EMAIL</span>
                  <input
                    autoComplete="email"
                    aria-describedby={
                      errors.email ? "contact-email-error" : undefined
                    }
                    aria-invalid={Boolean(errors.email)}
                    id="contact-email"
                    maxLength={254}
                    name="email"
                    onChange={handleChange}
                    required
                    type="email"
                    value={values.email}
                  />
                  {errors.email && (
                    <span className="contact-field__error" id="contact-email-error">
                      {errors.email}
                    </span>
                  )}
                </label>

                <label
                  className="contact-field contact-field--wide"
                  htmlFor="contact-enquiry"
                >
                  <span>ENQUIRY TYPE</span>
                  <select
                    aria-describedby={
                      errors.enquiryType ? "contact-enquiry-error" : undefined
                    }
                    aria-invalid={Boolean(errors.enquiryType)}
                    id="contact-enquiry"
                    name="enquiryType"
                    onChange={handleChange}
                    required
                    value={values.enquiryType}
                  >
                    <option value="">Select an enquiry type</option>
                    {content.form.enquiryTypes.map(({ label, value }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {errors.enquiryType && (
                    <span
                      className="contact-field__error"
                      id="contact-enquiry-error"
                    >
                      {errors.enquiryType}
                    </span>
                  )}
                </label>

                <label
                  className="contact-field contact-field--wide"
                  htmlFor="contact-message"
                >
                  <span>MESSAGE</span>
                  <textarea
                    aria-describedby={
                      errors.message ? "contact-message-error" : undefined
                    }
                    aria-invalid={Boolean(errors.message)}
                    id="contact-message"
                    maxLength={20000}
                    name="message"
                    onChange={handleChange}
                    required
                    rows="5"
                    value={values.message}
                  />
                  {errors.message && (
                    <span
                      className="contact-field__error"
                      id="contact-message-error"
                    >
                      {errors.message}
                    </span>
                  )}
                </label>
              </div>

              {feedback && (
                <p
                  className={`contact-form__feedback contact-form__feedback--${feedback.type}`}
                  role={feedback.type === "error" ? "alert" : "status"}
                >
                  {feedback.message}
                </p>
              )}

              <div className="contact-form__actions">
                <Button
                  disabled={isSubmitting || submitted}
                  type="submit"
                >
                  SEND MESSAGE <span aria-hidden="true">↗</span>
                </Button>
              </div>
            </form>
          </section>
        </Container>
      </section>

      <section
        aria-labelledby="contact-opportunities-title"
        className="contact-section contact-section--opportunities"
      >
        <Container className="contact-section__inner">
          <SectionHeading
            eyebrow={content.opportunities.eyebrow}
            title={
              <span id="contact-opportunities-title">
                {content.opportunities.title}
              </span>
            }
            description={content.opportunities.description}
          />
          <div className="contact-opportunities">
            {content.opportunities.groups.map(({ description, title }, index) => (
              <article className="contact-opportunity" key={title}>
                <span className="contact-opportunity__index">
                  0{index + 1}
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </Container>
      </section>

      <section
        aria-labelledby="contact-closing-title"
        className="contact-closing"
      >
        <Container className="contact-closing__inner">
          <p>{content.closing.eyebrow}</p>
          <h2 id="contact-closing-title">{content.closing.title}</h2>
          <p className="contact-closing__description">
            {content.closing.description}
          </p>
          <div className="contact-closing__actions">
            <Button to="/live">LISTEN LIVE</Button>
            {contact.email.href && <a className="button button--secondary" href={contact.email.href}>EMAIL THE STATION</a>}
          </div>
        </Container>
      </section>
    </div>
  );
}

export default ContactPage;
