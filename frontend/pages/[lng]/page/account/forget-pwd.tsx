import { useMutation } from "@apollo/client/react";
import { FORGET_PASSWORD } from "../../../../GraphQL/Mutations/authMutations";
import EmailAction from "../../../../components/storefront/EmailAction";
import LocalLink from "../../../../components/LocalLink";
import useStoreText from "../../../../components/storefront/useStoreText";

export default function ForgotPassword() {
  const { text } = useStoreText();
  const [send, { loading, error, data }] = useMutation(FORGET_PASSWORD);
  return <EmailAction title={text("forgot")} busy={loading} action={text("sendReset")}
    failure={error ? text("sendResetFailure") : ""}
    success={data?.forgetPassword && text("sendResetSuccess")}
    send={email => send({ variables: { email } })}>
    <LocalLink href="/page/account/login" className="hs-text-button">{text("signIn")}</LocalLink>
  </EmailAction>;
}
