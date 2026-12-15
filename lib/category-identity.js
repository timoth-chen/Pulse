'use strict';

const parents = {
  'Food & drink': ['Utensils', '#687828'],
  Home: ['House', '#5552ad'],
  Transport: ['Car', '#246cba'],
  Shopping: ['ShoppingBag', '#a24075'],
  'Health & wellbeing': ['HeartPulse', '#b44d55'],
  Lifestyle: ['Ticket', '#8151b2'],
  Financial: ['Landmark', '#616b91'],
  'Learning & work': ['BookOpen', '#277f70'],
  Income: ['Wallet', '#228361'],
  Transfers: ['ArrowLeftRight', '#64748b'],
  Other: ['Tag', '#73758a'],
};

const children = {
  Groceries: ['ShoppingBasket', '#159047'],
  'Restaurants & Eating out': ['Utensils', '#d55b12'],
  'Coffee Shops': ['Coffee', '#986443'],
  Drinks: ['Wine', '#8254b7'],
  Desserts: ['CakeSlice', '#ba4b8b'],
  Rent: ['House', '#5b5aba'],
  Utilities: ['Zap', '#c88905'],
  'Home Improvement': ['Hammer', '#a15a34'],
  'Furniture & Housewares': ['Armchair', '#9766a8'],
  'Internet & Streaming': ['Wifi', '#227f8a'],
  Phone: ['Smartphone', '#4f78a7'],
  'Auto Payment': ['Car', '#345ea9'],
  'Auto Maintenance': ['Wrench', '#6c7493'],
  Gas: ['Fuel', '#c16445'],
  'Parking & Tolls': ['SquareParking', '#1679ca'],
  'Public Transit': ['Bus', '#1d8b83'],
  'Taxi & Ride Shares': ['CarTaxiFront', '#9364a8'],
  Biking: ['Bike', '#56844a'],
  Shopping: ['ShoppingBag', '#b24b78'],
  Clothing: ['Shirt', '#7652a2'],
  Electronics: ['Laptop', '#377da5'],
  Healthcare: ['HeartPulse', '#cf3066'],
  Medical: ['Pill', '#207e8f'],
  Fitness: ['Dumbbell', '#8255b7'],
  'Personal Care': ['Droplets', '#397f82'],
  'Entertainment & Recreation': ['Gamepad2', '#8d3dc5'],
  Subscriptions: ['Repeat2', '#456ba6'],
  'Travel & Vacation': ['Plane', '#258295'],
  Activaties: ['Puzzle', '#a75e45'],
  Personal: ['UserRound', '#aa4d83'],
  Pets: ['PawPrint', '#627d3e'],
  Gifts: ['Gift', '#be5870'],
  Lottery: ['Ticket', '#a66b26'],
  'Financial Fees': ['Receipt', '#434cc1'],
  'Financial & Legal Services': ['Landmark', '#536991'],
  Insurance: ['ShieldCheck', '#2a807b'],
  Taxes: ['ReceiptText', '#8654a3'],
  'Government & Legal': ['Scale', '#66748c'],
  'Loan Repayment': ['HandCoins', '#56814f'],
  'Student Loans': ['GraduationCap', '#a55078'],
  Education: ['BookOpen', '#25827c'],
  'Personal Development': ['Lightbulb', '#a96f33'],
  'Work Expenses': ['BriefcaseBusiness', '#4b6da3'],
  Uncategorized: ['Tag', '#77798c'],
  Miscellaneous: ['Boxes', '#8e609d'],
  'Cash & ATM': ['Banknote', '#4c8567'],
  Paychecks: ['Banknote', '#26775c'],
  Salary: ['BriefcaseBusiness', '#28856d'],
  Income: ['Wallet', '#496ca2'],
  'Other Income': ['CircleDollarSign', '#3b7d8f'],
  'Tax Return': ['ReceiptText', '#6c5baf'],
  Interest: ['Percent', '#6e8135'],
  Cashback: ['Coins', '#9d711e'],
  'Credit Card Payment': ['CreditCard', '#7238c8'],
  Payment: ['CreditCard', '#7238c8'],
  Transfer: ['ArrowLeftRight', '#59758c'],
  Reimbursement: ['Handshake', '#498782'],
  'Partner Repayment': ['Handshake', '#498782'],
  'Balance Adjustments': ['Scale', '#7c6d98'],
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
function fallbackColor(name) {
  const hash = [...name.toLowerCase()].reduce((value, char) => Math.imul(value ^ char.codePointAt(0), 16777619), 2166136261);
  return fallback[(hash >>> 0) % fallback.length];
}
function parentIdentity(group, settings) {
  const parent = settings.find(category => category.isParent && category.group === group);
  const legacy = settings.find(category => category.group === group && category.groupColor);
  const [icon, color] = defaultParents.get(identityKey(group)) || ['Tag', fallbackColor(group)];
  return { groupColor: parent?.groupColor || legacy?.groupColor || color, groupIcon: parent?.lucideIcon || icon,
    defaultGroupIcon: icon, customGroupIcon: parent?.lucideIcon || '' };
}
function categoryIdentity(name, group, settings, saved) {
  const parent = parentIdentity(group, settings);
  const names = [name, ...(saved?.previousNames || [])];
  const [icon, color] = names.map(childDefault).find(Boolean) || ['', fallbackColor(name)];
  return { ...parent, identityColor: saved?.identityColor || color, iconName: saved?.lucideIcon || icon || parent.groupIcon,
    defaultIconName: icon || parent.groupIcon,
    customIdentityColor: saved?.identityColor || '' };
}

module.exports = { categoryIdentity, parentIdentity, defaultCategoryKey };
