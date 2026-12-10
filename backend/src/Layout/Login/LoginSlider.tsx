/** Editorial brand panel; no legacy slider assets or third-party logo. */
export default function LoginSlider() {
  return (
    <aside className="md-auth-brand" aria-label="HighStyle — Maison editorial identity">
      <div className="md-auth-brand-top">
        <span className="md-auth-monogram" aria-hidden="true">HS</span>
        <span className="md-auth-wordmark">HighStyle<small>FASHION / EDITORIAL</small></span>
      </div>
      <div className="md-auth-brand-story">
        <span className="md-auth-kicker">PRIVATE WORKSPACE / 2027</span>
        <p className="md-auth-display">Every detail.<br/>Every collection.</p>
        <p className="md-auth-brand-description">Your collection, your signature. A refined workspace for HighStyle administration and merchandising.</p>
        <p lang="ar" dir="rtl" className="md-auth-arabic">مساحة لإدارة مجموعاتك ومنتجاتك بكل دقة.</p>
      </div>
      <div className="md-auth-brand-bottom"><span>HIGHSTYLE / THE MAISON EDIT</span><span>01 — 27</span></div>
    </aside>
  );
}
