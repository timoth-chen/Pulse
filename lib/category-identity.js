'use strict';

const emojiOptions = require('./category-emoji.json');

const parents = {
  'Food & drink': ['Utensils', '#158047'],
  Home: ['House', '#7d52af'],
  Transport: ['Car', '#246cba'],
  Shopping: ['ShoppingBag', '#a24075'],
  'Health & wellbeing': ['HeartPulse', '#b44d55'],
  Lifestyle: ['Ticket', '#a76b20'],
  Financial: ['Landmark', '#514dc0'],
  'Learning & work': ['BookOpen', '#277f70'],
  Income: ['Wallet', '#658226'],
  Transfers: ['ArrowLeftRight', '#178391'],
  Other: ['Tag', '#73758a'],
};

const children = {
  Groceries: 'ShoppingBasket',
  'Restaurants & Eating out': 'Utensils',
  'Coffee Shops': 'Coffee',
  Drinks: 'Wine',
  Desserts: 'CakeSlice',
  Rent: 'House',
  Utilities: 'Zap',
  'Home Improvement': 'Hammer',
  'Furniture & Housewares': 'Armchair',
  'Internet & Streaming': 'Wifi',
  Phone: 'Smartphone',
  'Auto Payment': 'Car',
  'Auto Maintenance': 'Wrench',
  Gas: 'Fuel',
  'Parking & Tolls': 'SquareParking',
  'Public Transit': 'Bus',
  'Taxi & Ride Shares': 'CarTaxiFront',
  Biking: 'Bike',
  Shopping: 'ShoppingBag',
  Clothing: 'Shirt',
  Electronics: 'Laptop',
  Healthcare: 'HeartPulse',
  Medical: 'Pill',
  Fitness: 'Dumbbell',
  'Personal Care': 'Droplets',
  'Entertainment & Recreation': 'Gamepad2',
  Subscriptions: 'Repeat2',
  'Travel & Vacation': 'Plane',
  Activaties: 'Puzzle',
  Personal: 'UserRound',
  Pets: 'PawPrint',
  Gifts: 'Gift',
  Lottery: 'Ticket',
  'Financial Fees': 'Receipt',
  'Financial & Legal Services': 'Landmark',
  Insurance: 'ShieldCheck',
  Taxes: 'ReceiptText',
  'Government & Legal': 'Scale',
  'Loan Repayment': 'HandCoins',
  'Student Loans': 'GraduationCap',
  Education: 'BookOpen',
  'Personal Development': 'Lightbulb',
  'Work Expenses': 'BriefcaseBusiness',
  Uncategorized: 'Tag',
  Miscellaneous: 'Boxes',
  'Cash & ATM': 'Banknote',
  Paychecks: 'Banknote',
  Salary: 'BriefcaseBusiness',
  Income: 'Wallet',
  'Other Income': 'CircleDollarSign',
  'Tax Return': 'ReceiptText',
  Interest: 'Percent',
  Cashback: 'Coins',
  'Credit Card Payment': 'CreditCard',
  Payment: 'CreditCard',
  Transfer: 'ArrowLeftRight',
  Reimbursement: 'Handshake',
  'Partner Repayment': 'Handshake',
  'Balance Adjustments': 'Scale',
  Investments: 'ChartNoAxesCombined',
  Savings: 'PiggyBank',
};
const fallback = ['#4678a0', '#91804b', '#497f75', '#97605e', '#7861a0', '#a35982', '#58804c', '#4a6a9c'];
const identityKey = name => name.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\band\b/g, '&');
const byName = entries => new Map(Object.entries(entries).map(([name, entry]) => [identityKey(name), entry]));
const defaultParents = byName(parents);
const defaultChildren = byName(children);
const aliases = new Map([
  ['restaurants', 'Restaurants & Eating out'],
  ['dining', 'Restaurants & Eating out'],
  ['coffee', 'Coffee Shops'],
  ['parking', 'Parking & Tolls'],
  ['health care', 'Healthcare'],
  ['entertainment', 'Entertainment & Recreation'],
  ['activities', 'Activaties'],
  ['card payment', 'Credit Card Payment'],
  ['credit card payments', 'Credit Card Payment'],
  ['bank fees', 'Financial Fees'],
]);
function defaultCategoryKey(name) {
  const key = identityKey(name);
  return identityKey(aliases.get(key) || name);
}
function childDefault(name) {
  return defaultChildren.get(defaultCategoryKey(name));
}
function stableHash(name) {
  return [...identityKey(name)].reduce((value, char) =>
    Math.imul(value ^ char.codePointAt(0), 16777619), 2166136261) >>> 0;
}
function fallbackColor(name) {
  return fallback[stableHash(name) % fallback.length];
}

// Keep the family hue while moving the RGB channels together through a bounded
// range of HSL lightness and saturation. Rendering uses perceptual OKLCH tints.
function inheritedColor(parent, key) {
  const hash = stableHash(key);
  const channels = parent.match(/[0-9a-f]{2}/gi).map(channel => parseInt(channel, 16) / 255);
  const min = Math.min(...channels);
  const max = Math.max(...channels);
  const lightness = (min + max) / 2;
  const range = 1 - Math.abs(2 * lightness - 1);
  const saturation = range ? (max - min) / range : 0;
  const nextLightness = Math.max(0.22, Math.min(0.69, lightness)) + [-0.07, -0.02, 0.03, 0.08][hash % 4];
  const nextRange = 1 - Math.abs(2 * nextLightness - 1);
  const nextSaturation = Math.min(0.93, saturation * [0.8, 0.94, 1.08][(hash >>> 8) % 3]);
  const scale = range ? nextRange * nextSaturation / (max - min || range) : 0;
  return '#' + channels.map(channel =>
    Math.round(255 * (nextLightness + (channel - lightness) * scale)).toString(16).padStart(2, '0')).join('');
}
const oldIcons = {
  Groceries: 'ShoppingBasket', Dining: 'Utensils', Health: 'HeartPulse',
  Fitness: 'Dumbbell', Bank: 'Landmark', Card: 'CreditCard', Home: 'House',
  Travel: 'Plane', Pets: 'PawPrint', Study: 'BookOpen', Shop: 'ShoppingBag',
  Transfer: 'ArrowLeftRight', ReceiptText: 'Receipt',
};
const iconKey = name => name.trim().replace(/^lucide[-:]\s*/i, '').replace(/[-_\s]/g, '').replace(/icon$/i, '').toLowerCase();
const emojiByIcon = new Map([
  ...Object.entries(emojiOptions).map(([key, [, emoji]]) => [iconKey(key), emoji]),
  ...Object.entries(oldIcons).map(([key, icon]) => [iconKey(key), emojiOptions[icon][1]]),
]);
const defaultEmojiOverrides = new Map([
  ['restaurants & eating out', '🍔'], ['education', '🎓'],
  ['salary', '💰'], ['entertainment & recreation', '🎬'],
]);
function colourEmoji(value) {
  if (typeof value !== 'string' || value.length > 32) return '';
  const candidate = value.trim().replace(/\uFE0E/g, '');
  if (/^\p{RGI_Emoji}$/v.test(candidate)) return candidate;
  const qualified = candidate + '\uFE0F';
  return /^\p{RGI_Emoji}$/v.test(qualified) ? qualified : '';
}
function configuredEmoji(saved, legacyEmoji) {
  if (!saved) return '';
  if (saved.emoji !== undefined) return colourEmoji(saved.emoji);
  return emojiByIcon.get(iconKey(saved.lucideIcon || '')) || colourEmoji(legacyEmoji);
}
function parentIdentity(group, settings) {
  const parent = settings.find(category => category.isParent && category.group === group);
  const validColor = color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
  const legacy = settings.find(category => category.group === group && validColor(category.groupColor));
  const [icon, color] = defaultParents.get(identityKey(group)) || ['Tag', fallbackColor(group)];
  const defaultGroupEmoji = emojiOptions[icon][1];
  const customGroupEmoji = configuredEmoji(parent, parent?.icon);
  const groupColor = validColor(parent?.groupColor) ? parent.groupColor : legacy?.groupColor || color;
  return { groupId: parent?.id, defaultGroupEmoji, customGroupEmoji,
    groupEmoji: customGroupEmoji || defaultGroupEmoji, groupColor, groupIcon: parent?.lucideIcon || icon,
    defaultGroupIcon: icon, customGroupIcon: parent?.lucideIcon || '' };
}
function categoryIdentity(name, group, settings, saved, legacyEmoji) {
  const parent = parentIdentity(group, settings);
  const names = [name, ...(saved?.previousNames || [])];
  const defaultName = names.find(label => childDefault(label));
  const icon = defaultName ? childDefault(defaultName) : '';
  const color = inheritedColor(parent.groupColor, saved?.previousNames?.[0] || name);
  const defaultEmoji = (defaultName && defaultEmojiOverrides.get(defaultCategoryKey(defaultName))) ||
    (icon && emojiByIcon.get(iconKey(icon))) || parent.groupEmoji;
  const customEmoji = configuredEmoji(saved, legacyEmoji);
  return { ...parent, defaultEmoji, customEmoji, resolvedEmoji: customEmoji || defaultEmoji,
    defaultColor: color, identityColor: saved?.identityColor || color, iconName: saved?.lucideIcon || icon || parent.groupIcon,
    defaultIconName: icon || parent.groupIcon,
    customIdentityColor: saved?.identityColor || '' };
}

module.exports = { categoryIdentity, parentIdentity, defaultCategoryKey, colourEmoji };
