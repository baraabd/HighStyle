import { useCallback } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { CHECKOUT_PREFERENCES, RECORD_CHECKOUT_STEP, UPDATE_CHECKOUT_PREFERENCES } from "../../GraphQL/Mutations/checkoutJourney";

export default function useCheckoutJourney(customer) {
  const { data, loading, refetch } = useQuery(CHECKOUT_PREFERENCES, {
    skip: !customer?.id, fetchPolicy: "cache-and-network"
  });
  const [sendStep] = useMutation(RECORD_CHECKOUT_STEP);
  const [savePreferences, { loading: saving }] = useMutation(UPDATE_CHECKOUT_PREFERENCES);
  const preferences = {
    analytics: data?.checkoutPreferences?.analytics === true,
    reminders: data?.checkoutPreferences?.reminders === true
  };
  const enabled = !!customer?.id && preferences.analytics;
  const record = useCallback(stage => {
    if (!enabled) return;
    // Metrics are optional, never block checkout or reveal user data in errors.
    sendStep({ variables: { stage } }).catch(() => {});
  }, [enabled, sendStep]);
  const update = useCallback(async (next) => {
    if (!customer?.id) return;
    await savePreferences({ variables: { analytics: next.analytics === true, reminders: next.reminders === true } });
    await refetch();
  }, [customer?.id, savePreferences, refetch]);
  return { preferences, analyticsEnabled: enabled, record, updatePreferences: update, preferencesLoading: loading, preferencesSaving: saving };
}
