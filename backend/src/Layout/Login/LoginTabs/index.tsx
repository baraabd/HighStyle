import LoginForm from "./LoginForm";

export default function LoginTabs() {
  return (
    <section className="md-auth-form-panel" aria-labelledby="highstyle-login-title">
      <div className="md-auth-form-heading">
        <span className="md-auth-form-kicker">ACCESS / ADMINISTRATION</span>
        <h1 id="highstyle-login-title">Welcome to HighStyle.</h1>
        <p>Sign in to your administration and merchant workspace.</p>
      </div>
      <LoginForm />
      <p className="md-auth-staff-note">Staff accounts must be provisioned by an authorized administrator.</p>
    </section>
  );
}
