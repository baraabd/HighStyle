import MainProvider from "@/MainProvider";
import ClientToastContainer from "./ClientToastContainer";
import "../index.scss";
import { ApolloWrapper } from "./ApolloWrapper";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <title>HighStyle | Merchant & Admin Studio</title>
        <link
          rel="icon"
          href={`../../assets/images/logo/favicon.png`}
          type="image/x-icon"
        />
        <link
          rel="shortcut icon"
          href={`../../assets/images/dashboard/favicon.png`}
          type="image/x-icon"
        />
        {/* Browser-loaded fonts keep the build independent of Google availability. */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&family=Tajawal:wght@400;500;600;700&family=Cormorant+Garamond:wght@500;600&family=DM+Sans:wght@500;600&family=Inter:wght@100..900&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Nunito:ital,wght@0,200;0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,300;1,400;1,500;1,600;1,700;1,800;1,900&display=swap"
        />
      </head>
      <body style={{ fontFamily: "'Inter', Arial, sans-serif" }}>
        <ApolloWrapper>
          <MainProvider>{children}</MainProvider>
          <ClientToastContainer />
        </ApolloWrapper>
      </body>
    </html>
  );
}
