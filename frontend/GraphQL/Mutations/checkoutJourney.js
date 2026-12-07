import { gql } from "@apollo/client";

export const CHECKOUT_PREFERENCES = gql`
  query CheckoutPreferences { checkoutPreferences { analytics reminders } }
`;
export const RECORD_CHECKOUT_STEP = gql`
  mutation RecordCheckoutStep($stage: CheckoutStage!) { recordCheckoutStep(stage: $stage) }
`;
export const UPDATE_CHECKOUT_PREFERENCES = gql`
  mutation UpdateCheckoutPreferences($analytics: Boolean!, $reminders: Boolean!) {
    updateCheckoutPreferences(analytics: $analytics, reminders: $reminders) { analytics reminders }
  }
`;
