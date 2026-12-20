import useStoreText from "../../../components/storefront/useStoreText";
import { useMutation } from "@apollo/client/react";
import EmailAction from "../../../components/storefront/EmailAction";
import { NOTIFY_ME } from "../../../GraphQL/Mutations/comingsoonMutations";

export default function ComingSoon() {
  const { text } = useStoreText();
  const [notifyMe, { loading, data, error }] = useMutation(NOTIFY_ME);
  return <EmailAction title={text("openingSoon")} busy={loading}
    action={text(loading ? "notifying" : "notifyMe")}
    failure={error ? text("notifyFailure") : ""}
    success={data?.notifyMe}
    send={email => notifyMe({ variables: { email } })} />;
}
