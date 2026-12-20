import type { DocumentContext } from "next/document"

import Document, { Html, Head, Main, NextScript } from 'next/document'
import { documentLocale } from '../components/storefront/commerce'

class MyDocument extends Document<{ language: string }> {
  static async getInitialProps(ctx: DocumentContext) {
    const initialProps = await Document.getInitialProps(ctx)
    return { ...initialProps, language: documentLocale(ctx) }
  }

  render() {
    return (
      <Html lang={this.props.language} dir={this.props.language === "ar" ? "rtl" : "ltr"}>
        <Head />
        <body>
          <Main />
          <NextScript />
        </body>
      </Html>
    )
  }
}

export default MyDocument
