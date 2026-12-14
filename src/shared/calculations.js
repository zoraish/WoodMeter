export const PI_WOOD = 3.14159265;
export const CUBIC_INCHES_PER_CFT = 1728;

export const WOOD_TYPES = Object.freeze({
  ROUND: 'round',
  RECTANGULAR: 'rectangular',
});

/**
 * Parse a finite number from user input. Returns NaN if invalid/empty.
 */
export function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return NaN;
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * Validate and calculate a single Round Wood measurement.
 * Formula:
 *   Diameter = Circumference / 3.14159265
 *   CFT = (Circumference * Circumference * Length) / (4 * 3.14159265 * 1728)
 *   Total CFT = CFT Per Piece * Quantity
 *   Total Price = Total CFT * Rate Per CFT
 */
export function calculateRoundWood(input) {
  const lengthInches = toFiniteNumber(input.lengthInches);
  const circumferenceInches = toFiniteNumber(input.circumferenceInches);
  const quantity = toFiniteNumber(input.quantity);
  const ratePerCft = toFiniteNumber(input.ratePerCft);

  const errors = [];
  if (!Number.isFinite(lengthInches) || lengthInches <= 0) {
    errors.push('Length (inches) must be greater than 0.');
  }
  if (!Number.isFinite(circumferenceInches) || circumferenceInches <= 0) {
    errors.push('Circumference / Ghera (inches) must be greater than 0.');
  }
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isInteger(quantity)) {
    errors.push('Quantity must be a positive whole number.');
  }
  if (!Number.isFinite(ratePerCft) || ratePerCft < 0) {
    errors.push('Rate per CFT must be 0 or greater.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const diameterInches = circumferenceInches / PI_WOOD;
  const cftPerPiece =
    (circumferenceInches * circumferenceInches * lengthInches) /
    (4 * PI_WOOD * CUBIC_INCHES_PER_CFT);
  const totalCft = cftPerPiece * quantity;
  const totalAmount = totalCft * ratePerCft;

  return {
    valid: true,
    errors: [],
    woodType: WOOD_TYPES.ROUND,
    lengthInches,
    circumferenceInches,
    widthInches: null,
    heightInches: null,
    diameterInches,
    quantity,
    ratePerCft,
    cftPerPiece,
    totalCft,
    totalAmount,
  };
}

/**
 * Validate and calculate a single Rectangular Wood measurement.
 * Formula:
 *   CFT = (Length * Width * Height) / 1728
 *   Total CFT = CFT Per Piece * Quantity
 *   Total Price = Total CFT * Rate Per CFT
 */
export function calculateRectangularWood(input) {
  const lengthInches = toFiniteNumber(input.lengthInches);
  const widthInches = toFiniteNumber(input.widthInches);
  const heightInches = toFiniteNumber(input.heightInches);
  const quantity = toFiniteNumber(input.quantity);
  const ratePerCft = toFiniteNumber(input.ratePerCft);

  const errors = [];
  if (!Number.isFinite(lengthInches) || lengthInches <= 0) {
    errors.push('Length (inches) must be greater than 0.');
  }
  if (!Number.isFinite(widthInches) || widthInches <= 0) {
    errors.push('Width (inches) must be greater than 0.');
  }
  if (!Number.isFinite(heightInches) || heightInches <= 0) {
    errors.push('Height / Thickness (inches) must be greater than 0.');
  }
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isInteger(quantity)) {
    errors.push('Quantity must be a positive whole number.');
  }
  if (!Number.isFinite(ratePerCft) || ratePerCft < 0) {
    errors.push('Rate per CFT must be 0 or greater.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const cftPerPiece =
    (lengthInches * widthInches * heightInches) / CUBIC_INCHES_PER_CFT;
  const totalCft = cftPerPiece * quantity;
  const totalAmount = totalCft * ratePerCft;

  return {
    valid: true,
    errors: [],
    woodType: WOOD_TYPES.RECTANGULAR,
    lengthInches,
    circumferenceInches: null,
    widthInches,
    heightInches,
    diameterInches: null,
    quantity,
    ratePerCft,
    cftPerPiece,
    totalCft,
    totalAmount,
  };
}

/**
 * Dispatch calculation strictly by wood type so formulas are never mixed.
 */
export function calculateMeasurement(input) {
  if (!input || !input.woodType) {
    return { valid: false, errors: ['Wood type is required (round or rectangular).'] };
  }
  if (input.woodType === WOOD_TYPES.ROUND) {
    return calculateRoundWood(input);
  }
  if (input.woodType === WOOD_TYPES.RECTANGULAR) {
    return calculateRectangularWood(input);
  }
  return { valid: false, errors: [`Unsupported wood type: ${input.woodType}`] };
}

/**
 * Compute live summary and bill totals from a list of measurement items.
 * Preserves full floating-point precision internally.
 */
export function calculateBillSummary(items = [], options = {}) {
  let roundCft = 0;
  let rectCft = 0;
  let roundAmount = 0;
  let rectAmount = 0;
  let roundQuantity = 0;
  let rectQuantity = 0;
  let roundEntries = 0;
  let rectEntries = 0;

  for (const item of items) {
    const calc = calculateMeasurement(item);
    if (!calc.valid) continue;

    if (calc.woodType === WOOD_TYPES.ROUND) {
      roundCft += calc.totalCft;
      roundAmount += calc.totalAmount;
      roundQuantity += calc.quantity;
      roundEntries += 1;
    } else if (calc.woodType === WOOD_TYPES.RECTANGULAR) {
      rectCft += calc.totalCft;
      rectAmount += calc.totalAmount;
      rectQuantity += calc.quantity;
      rectEntries += 1;
    }
  }

  const grandTotalCft = roundCft + rectCft;
  const totalEntries = roundEntries + rectEntries;
  const totalQuantity = roundQuantity + rectQuantity;
  const subtotal = roundAmount + rectAmount;

  const rawDiscount = toFiniteNumber(options.discount ?? 0);
  const rawAdvance = toFiniteNumber(options.advancePayment ?? 0);

  const discount = Number.isFinite(rawDiscount) && rawDiscount >= 0 ? rawDiscount : 0;
  const advancePayment = Number.isFinite(rawAdvance) && rawAdvance >= 0 ? rawAdvance : 0;

  const finalAmount = subtotal - discount;
  const remainingBalance = finalAmount - advancePayment;

  return {
    roundCft,
    rectCft,
    grandTotalCft,
    roundEntries,
    rectEntries,
    totalEntries,
    roundQuantity,
    rectQuantity,
    totalQuantity,
    roundAmount,
    rectAmount,
    subtotal,
    discount,
    advancePayment,
    finalAmount,
    remainingBalance,
  };
}

/**
 * Format CFT up to 3 decimal places for display only.
 */
export function formatCft(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.000';
  return num.toFixed(3);
}

/**
 * Format currency in INR for display.
 */
export function formatINR(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}
