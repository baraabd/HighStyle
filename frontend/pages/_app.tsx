import type { AppProps } from "next/app";
import Head from "next/head";
import "react-toastify/dist/ReactToastify.css";
import "../styles/storefront.css";
import "../styles/maison-editorial.css";
import "../styles/experience.css";
import { ExperienceProvider } from "../components/storefront/Experience";
import { ToastContainer } from "react-toastify/unstyled";
import { ApolloProvider } from "@apollo/client/react";
import client from "../lib/apolloClient";
import { CustomerSessionProvider } from "../components/storefront/useCustomer";

export default function MyApp({ Component, pageProps }: AppProps) {
  return <ApolloProvider client={client}>
    <Head><meta name="viewport" content="width=device-width, initial-scale=1" /><title>HighStyle | Fashion & lifestyle</title><link rel="icon" href="/assets/images/favicon/1.png" /></Head>
    <CustomerSessionProvider>
      <ExperienceProvider><Component {...pageProps} /></ExperienceProvider>
      <ToastContainer position="bottom-center" autoClose={3000} hideProgressBar closeOnClick theme="light" />
    </CustomerSessionProvider>
  </ApolloProvider>;
}
