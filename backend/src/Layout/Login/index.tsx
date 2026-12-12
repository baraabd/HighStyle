import LoginTabs from "./LoginTabs";
import LoginSlider from "./LoginSlider";

export default function Login() {
  return (
    <main className="md-auth-shell md-auth-2027">
      <div className="md-auth-layout">
        <LoginSlider />
        <LoginTabs />
      </div>
      <footer className="md-auth-footer"><span>HIGHSTYLE — PRIVATE WORKSPACE</span><span>Administration · Merchant Studio</span></footer>
    </main>
  );
}
