import MainProvider from "@/MainProvider";
import ClientToastContainer from "./ClientToastContainer";
import "bootstrap/dist/css/bootstrap.min.css";
import "../index.scss";
import "../../../shared/maison.css";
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
        <link rel="icon" href="/assets/images/dashboard/favicon.png" type="image/png" />
      </head>
      <body>
        <ApolloWrapper>
          <MainProvider>{children}</MainProvider>
          <ClientToastContainer />
        </ApolloWrapper>
      </body>
    </html>
  );
}
