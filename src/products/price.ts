// One rule for "is the offer still on", used for display and for billing.
export const liveOffer = (p: { offerPrice?: number | null; discountExpiryDate?: Date | null }) =>
  p.offerPrice && !(p.discountExpiryDate && p.discountExpiryDate.getTime() <= Date.now()) ? p.offerPrice : null;
