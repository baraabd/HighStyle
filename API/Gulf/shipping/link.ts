const carrierLinks = {
  DHL: 'https://www.dhl.com/global-en/home/tracking.html?tracking-id=',
  FEDEX: 'https://www.fedex.com/fedextrack/?trknbr=',
  UPS: 'https://www.ups.com/track?tracknum=',
};

export function trackingUrl(carrier: keyof typeof carrierLinks | "CJ", number: string) {
  if (carrier === "CJ") return "#tracking";
  if (!Object.hasOwn(carrierLinks, carrier)) throw new Error('Unsupported carrier');
  return carrierLinks[carrier] + encodeURIComponent(number);
}
