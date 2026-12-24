import { Link, useParams } from "react-router-dom";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import { siteConfig } from "../../config/site";
import { getShowBySlug } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import ShowArtwork from "./ShowArtwork";
import ShowScheduleList from "./ShowScheduleList";
import "./shows-page.css";

function ShowDetailPage() {
  const { slug } = useParams();
  const { data: show, error, isLoading, retry } =
    useContentQuery(getShowBySlug, slug);

  if (isLoading || error) {
    return (
      <div className="shows-page">
        <section className="show-detail show-detail--unavailable">
          <Container className="show-detail__content">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  if (!show) {
    return (
      <div className="shows-page">
        <section
          aria-labelledby="show-unavailable-title"
          className="show-detail show-detail--unavailable"
        >
          <Container className="show-detail__content">
            <span className="shows-hero__eyebrow">
              {siteConfig.brand.stationName}{" "}
              <span aria-hidden="true">/</span> SHOWS
            </span>
            <h1 id="show-unavailable-title">SHOW NOT AVAILABLE</h1>
            <p>
              This show has not been published or is no longer available.
            </p>
            <Button to="/shows" variant="secondary">
              BACK TO SHOWS
            </Button>
          </Container>
        </section>
      </div>
    );
  }

  return (
    <div className="shows-page">
      <section
        aria-labelledby="show-detail-title"
        className="show-detail"
      >
        <Container className="show-detail__content">
          <Link className="show-detail__back" to="/shows">
            ← ALL SHOWS
          </Link>

          <div className="show-detail__layout">
            <div className="show-detail__artwork">
              <ShowArtwork show={show} />
            </div>
            <div className="show-detail__information">
              <span className="shows-hero__eyebrow">
                {siteConfig.brand.stationName}{" "}
                <span aria-hidden="true">/</span> SHOW
              </span>
              <h1 id="show-detail-title">{show.title}</h1>
              <p className="show-detail__description">
                {show.description || "Show description coming soon."}
              </p>
              <dl className="show-metadata show-metadata--detail">
                <div>
                  <dt>PRESENTER</dt>
                  <dd>{show.presenterName || "Presenter to be announced"}</dd>
                </div>
                <div>
                  <dt>BROADCAST</dt>
                  <dd>
                    <ShowScheduleList schedules={show.schedules} />
                  </dd>
                </div>
              </dl>
              {(show.presenterBio || show.presenterArtworkUrl) && (
                <section
                  aria-label="Presenter profile"
                  className={`show-detail__presenter${show.presenterArtworkUrl ? "" : " show-detail__presenter--text-only"}`}
                >
                  {show.presenterArtworkUrl && (
                    <img
                      alt={
                        show.presenterArtworkAlt ||
                        `${show.presenterName || "Presenter"} portrait`
                      }
                      src={show.presenterArtworkUrl}
                    />
                  )}
                  {show.presenterBio && (
                    <div>
                      <span className="show-detail__presenter-label">
                        PRESENTER PROFILE
                      </span>
                      <p>{show.presenterBio}</p>
                    </div>
                  )}
                </section>
              )}
              <Button to="/live">
                LISTEN LIVE <span aria-hidden="true">↗</span>
              </Button>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}

export default ShowDetailPage;
