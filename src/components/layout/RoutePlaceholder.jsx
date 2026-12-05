import Container from "../ui/Container";
import SectionHeading from "../ui/SectionHeading";
import { siteConfig } from "../../config/site";

function RoutePlaceholder({ title }) {
  return (
    <section aria-labelledby="route-placeholder-title" className="route-stage">
      <Container className="route-stage__content">
        <span className="route-stage__index">
          {siteConfig.brand.stationName} / {siteConfig.brand.city}
        </span>
        <SectionHeading
          as="h1"
          className="route-stage__heading"
          eyebrow="THE NEXT CHAPTER"
          title={<span id="route-placeholder-title">{title}</span>}
        />
        <p className="route-stage__note">
          This section is being prepared.
        </p>
      </Container>
    </section>
  );
}

export default RoutePlaceholder;
