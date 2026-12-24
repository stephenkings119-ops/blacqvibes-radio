import { Link, useParams } from "react-router-dom";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import { siteConfig } from "../../config/site";
import { getMixBySlug } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import MixArtwork from "./MixArtwork";
import MixPlayButton from "./MixPlayButton";
import {
  formatContentDate,
  formatContentDuration,
} from "../../utils/contentFormatters";
import "./mixes-page.css";

function MixDetailPage() {
  const { mixSlug } = useParams();
  const { data: mix, error, isLoading, retry } =
    useContentQuery(getMixBySlug, mixSlug);

  if (isLoading || error) {
    return (
      <div className="mixes-page">
        <section className="mix-detail mix-detail--unavailable">
          <Container className="mix-detail__content">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  if (!mix) {
    return (
      <div className="mixes-page">
        <section
          aria-labelledby="mix-unavailable-title"
          className="mix-detail mix-detail--unavailable"
        >
          <Container className="mix-detail__content">
            <span className="mixes-hero__eyebrow">
              {siteConfig.brand.stationName}{" "}
              <span aria-hidden="true">/</span> MIXES
            </span>
            <h1 id="mix-unavailable-title">MIX NOT AVAILABLE</h1>
            <p>This mix has not been published or is no longer available.</p>
            <Button to="/mixes" variant="secondary">
              BACK TO MIXES
            </Button>
          </Container>
        </section>
      </div>
    );
  }

  return (
    <div className="mixes-page">
      <section aria-labelledby="mix-detail-title" className="mix-detail">
        <Container className="mix-detail__content">
          <Link className="mix-detail__back" to="/mixes">
            ← ALL MIXES
          </Link>

          <div className="mix-detail__layout">
            <div className="mix-detail__artwork">
              <MixArtwork mix={mix} />
            </div>
            <div className="mix-detail__information">
              <span className="mixes-hero__eyebrow">
                {siteConfig.brand.stationName}{" "}
                <span aria-hidden="true">/</span> DJ MIX
              </span>
              <h1 id="mix-detail-title">{mix.title}</h1>
              <span className="mix-detail__dj">
                {mix.djName || "DJ/creator to be announced"}
              </span>
              <p className="mix-detail__description">
                {mix.description || "Mix description coming soon."}
              </p>
              <div className="mix-metadata mix-metadata--detail">
                <span>
                  <small>GENRE</small>
                  {mix.genre || "Genre to be announced"}
                </span>
                <span>
                  <small>DURATION</small>
                  {formatContentDuration(mix.duration)}
                </span>
                <span>
                  <small>RELEASED</small>
                  {formatContentDate(
                    mix.releasedAt,
                    "Release date to be announced",
                  )}
                </span>
              </div>
              <div className="mix-detail__actions">
                <MixPlayButton mix={mix} />
                <Button to="/mixes" variant="secondary">
                  ALL MIXES
                </Button>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}

export default MixDetailPage;
