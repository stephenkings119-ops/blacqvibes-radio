const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateContactMessage(values) {
  const errors = {};

  if (!values.name.trim() || values.name.trim().length > 160) {
    errors.name = "Enter a name of 1 to 160 characters.";
  }

  if (!values.email.trim()) {
    errors.email = "Enter your email address.";
  } else if (values.email.trim().length > 254 || !emailPattern.test(values.email.trim())) {
    errors.email = "Enter a valid email address.";
  }

  if (!values.enquiryType) {
    errors.enquiryType = "Choose an enquiry type.";
  }

  if (!values.message.trim()) {
    errors.message = "Enter a message.";
  } else if (values.message.trim().length > 20000) {
    errors.message = "Your message must be 20,000 characters or fewer.";
  }

  return errors;
}

