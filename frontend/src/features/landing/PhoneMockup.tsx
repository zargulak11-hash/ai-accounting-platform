import { useLandingText } from "./landing-i18n";
import { PhoneDemo } from "./PhoneDemo";

/** Depth layers behind the phone body: stacked, they read as the frame's edge when the phone is angled. */
const EDGE_LAYERS = 6;

/**
 * A 3D-angled smartphone playing a silent, looping demo of the light-mode FINLEDIQ mobile app (PhoneDemo).
 * Fictional sample data only; it is not the real (authenticated) app and never follows the app themes.
 * The phone itself is deliberately never animated — only the content clipped inside its screen moves.
 */
export function PhoneMockup() {
  const { lt } = useLandingText();
  return (
    <figure className="lp-phone" aria-label={lt("hero.previewLabel")}>
      <div className="lp-phone-stand">
        <div className="lp-pedestal" aria-hidden />
        <div className="lp-phone-3d">
          {Array.from({ length: EDGE_LAYERS }, (_, index) => (
            <span key={index} className={`lp-phone-edge lp-phone-edge--${index + 1}`} aria-hidden />
          ))}
          <span className="lp-phone-btn lp-phone-btn--power" aria-hidden />
          <span className="lp-phone-btn lp-phone-btn--vol1" aria-hidden />
          <span className="lp-phone-btn lp-phone-btn--vol2" aria-hidden />
          <div className="lp-phone-body">
            <div className="lp-phone-screen" aria-hidden>
              <PhoneDemo />
              <span className="lp-phone-glare" />
            </div>
          </div>
        </div>
      </div>
      <figcaption className="lp-phone-caption">{lt("hero.previewNote")}</figcaption>
    </figure>
  );
}
