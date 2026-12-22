export const DEFAULT_CONFIG = {
  CLIENT_ID: '1048322108706-rj2sgrmi5ki8pjbjnf96l9v7i8ia1qrv.apps.googleusercontent.com',
  SPREADSHEET_ID: '1msYZtDkgZuctMRgWyLpV9kxA0ovYfcZnW7Ux2vtR8HI',
  VACATION_SPREADSHEET_ID: '1-9WpnAUiWaoj6QIxDdW56fDQbRpEYfxQ1pwE4hQxtMY',
  MOM_SPREADSHEET_ID: '1lAVqvLaJQ33WenJsb8TXrAB8sV4yHu1ifwgwdHqgOfo',
  ANTHONY_SPREADSHEET_ID: '1rTS8yjCMOMDht_0ztmJac7AIk4mpyXgmSlnmoj8U-BA',
  ALLOWED_EMAIL_HASH: '6f36593b758e77001e3d42b5c56d9214c1f80747f59f0a42795bd459e45f5c8c',
  AUTHORIZED_USERS: [
    {
      emailHash: '6f36593b758e77001e3d42b5c56d9214c1f80747f59f0a42795bd459e45f5c8c',
      role: 'owner',
      defaultArea: 'finances',
      displayName: 'Michael'
    },
    {
      emailHash: '032a9871430d1762c114b7f92b9af2c5c5fa8a1ea6c69772434a05b7f3bcfdf5',
      role: 'vacation',
      defaultArea: 'vacation',
      displayName: 'Anthony'
    }
  ]
};

export const SCOPES = 'https://www.googleapis.com/auth/spreadsheets openid email profile';

export const SHEET_RANGES = [
  'Bills!A2:J200',
  'Credit_Cards!A2:O100',
  'Income!A2:G50',
  'Accounts!A2:G50',
  'Mortgage_Schedule!A2:H20',
  'Canceled_Log!A2:F50',
  'CIT_Transfers!A2:F200',
  'Card_Rewards!A2:H100',
  'Action_Items!A2:K100',
  'Transactions_Audit!A2:L1000',
  'Rate_History!A2:I500',
  'Receipts!A2:I500',
  'Card_Vault!A2:E100',
  'Checking_Ledger!A2:F2000',
  'Sync_Log!A2:H300',
  'Retirement_Portfolio!A2:K50'
];

export const MOM_SHEET_RANGES = [
  'Mom_Summary!A2:J50',
  'Mom_Bills_Ledger!A2:M500',
  'Mom_Rent_Breakdown!A2:N100',
  'Email_Vetting_Log!A2:H100'
];

export const ANTHONY_SHEET_RANGES = [
  "'Fun Watch Queue'!B1:M1500",
  "'Cleaned Links Archive'!B1:M2600",
  "'Shared Links Index'!B1:M600",
  "'Sync_Log'!B1:I200"
];

export const BUCKET_DEFS = [
  {
    id: 'housing',
    title: 'Home & Housing',
    subtitle: 'Mortgage, HOA & home insurance',
    icon: 'home',
    barColor: 'bg-indigo-500',
    dotColor: 'bg-indigo-400',
    iconBg: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
    match: (cat) => /housing/i.test(cat)
  },
  {
    id: 'utilities',
    title: 'Utilities, Phone & Security',
    subtitle: 'Phone, electric, gas, internet, trash, water & home security',
    icon: 'zap',
    barColor: 'bg-sky-500',
    dotColor: 'bg-sky-400',
    iconBg: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    match: (cat) => /utilities|security/i.test(cat)
  },
  {
    id: 'subscriptions',
    title: 'Subscriptions & Travel',
    subtitle: 'Recurring memberships, media & annual renewals',
    icon: 'repeat',
    barColor: 'bg-amber-500',
    dotColor: 'bg-amber-400',
    iconBg: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    match: (cat) => /subscription|travel|timeshare/i.test(cat)
  },
  {
    id: 'transfers',
    title: 'Transfers & Investing',
    subtitle: 'Automated transfers & recurring investing',
    icon: 'trending-up',
    barColor: 'bg-emerald-500',
    dotColor: 'bg-emerald-400',
    iconBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    match: (cat) => /invest|transfer/i.test(cat)
  }
];

export function loadConfig() {
  return { ...DEFAULT_CONFIG };
}
