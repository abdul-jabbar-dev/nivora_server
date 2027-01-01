import { BadRequestException } from '@nestjs/common';

type Prices = { price?: number; offerPrice?: number | null; discountExpiryDate?: unknown; stock?: number };
type Saved = { price: number; offerPrice: number | null; discountExpiryDate: Date | null };

// The admin's numbers decide what customers pay, so they are checked here.
export function checkPrices(data: Prices, saved?: Saved) {
  const money = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (data.price !== undefined && !money(data.price)) throw new BadRequestException('Price must be 0 or more');
  if (data.stock !== undefined && !(Number.isInteger(data.stock) && data.stock >= 0)) {
    throw new BadRequestException('Stock must be a whole number, 0 or more');
  }
  const offer = data.offerPrice === undefined ? saved?.offerPrice : data.offerPrice;
  const price = data.price ?? saved?.price;
  const changed = data.price !== undefined || data.offerPrice !== undefined;
  if (changed && offer != null && !(money(offer) && offer > 0 && offer < (price ?? 0))) {
    throw new BadRequestException('Offer price must be more than 0 and less than the price');
  }
  // A different offer does not inherit the old one's end date.
  const old = saved?.discountExpiryDate;
  if (data.offerPrice && data.offerPrice !== saved?.offerPrice && data.discountExpiryDate === undefined && old && old.getTime() <= Date.now()) {
    data.discountExpiryDate = null;
  }
}
