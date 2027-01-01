import { BadRequestException } from '@nestjs/common';

export const SHIPPING_FEE = { sameday: 70, nationwide: 120 } as const;
const PAYMENTS = ['cod', 'bkash'];

const text = (value: any, name: string, required = false, max = 500) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (required && !clean) throw new BadRequestException(`${name} is required`);
  if (clean.length > max) throw new BadRequestException(`${name} is too long`);
  return clean || null;
};

// A Bangladeshi mobile number, also when typed with Bangla digits, spaces or +88.
const mobile = (value: any) => {
  const digits = String(value ?? '')
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[\s+-]/g, '')
    .replace(/^88/, '');
  if (!/^01[3-9]\d{8}$/.test(digits)) throw new BadRequestException('সঠিক মোবাইল নাম্বার দিন');
  return digits;
};

// Only these fields are taken from the client; prices and totals never are.
export function readOrder(body: any) {
  const items = body?.items;
  if (!Array.isArray(items) || !items.length || items.length > 50) {
    throw new BadRequestException('The order has no items');
  }
  const shippingMethod = body.shippingMethod as keyof typeof SHIPPING_FEE;
  if (!Object.hasOwn(SHIPPING_FEE, shippingMethod)) throw new BadRequestException('Choose a delivery method');
  const paymentMethod: string = body.paymentMethod || 'cod';
  if (!PAYMENTS.includes(paymentMethod)) throw new BadRequestException('Choose a payment method');
  const bkash = paymentMethod === 'bkash';
  return {
    items: items.map((item: any) => {
      const quantity = item?.quantity;
      if (typeof item?.productId !== 'string' || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        throw new BadRequestException('Each item needs a product and a quantity from 1 to 100');
      }
      return { productId: item.productId as string, quantity: quantity as number, variant: text(item.variant, 'Option', false, 200) };
    }),
    details: {
      customerName: text(body.customerName, 'Name', true, 100),
      address: text(body.address, 'Address', true),
      city: text(body.city, 'City'),
      zip: text(body.zip, 'Zip'),
      landmark: text(body.landmark, 'Landmark'),
      phoneNumber: mobile(body.phoneNumber),
      paymentMethod,
      shippingMethod: shippingMethod as string,
      bkashNumber: bkash ? text(body.bkashNumber, 'bKash number', true, 30) : null,
      trxId: bkash ? text(body.trxId, 'Transaction ID', true, 60) : null,
    },
  };
}
