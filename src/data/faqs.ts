/** Used for the visible FAQ AND the FAQPage structured data, so answer engines read exactly what people read. */
export type Faq = { q: string; a: string }

export const FAQS: Faq[] = [
  {
    q: 'What is TAKE A STEP?',
    a: 'TAKE A STEP is a savings app for students and low-income earners in Nigeria. It lets you save small amounts in plans such as Small Small, Fixed Plan and Special Plan, and buy airtime and data from the same wallet.',
  },
  {
    q: 'Who can use TAKE A STEP?',
    a: 'Anyone who wants to build a saving habit in small amounts. It is designed for students, traders, drivers, artisans, parents and other low-income earners who find big deposits hard.',
  },
  {
    q: 'How do I start saving?',
    a: 'Create an account, add money to your wallet, then choose a savings plan or set a goal such as school fees, rent or an emergency fund. You can start with whatever amount you can spare.',
  },
  {
    q: 'What savings plans are available?',
    a: 'You can use Small Small for automatic saving, Fixed Plan for a steady habit and Special Plan for a specific goal. There are also goal funds for Education, Rent, Business or Start-up, My Child Plan and an Emergency Fund.',
  },
  {
    q: 'Can I buy airtime and data on TAKE A STEP?',
    a: 'Yes. You can buy airtime and data from your wallet by entering a phone number and confirming the amount. You can also pay for services such as electricity, cable TV and exam pins.',
  },
  {
    q: 'Is my money safe?',
    a: 'Every deposit, withdrawal, transfer and purchase is recorded in your transaction history, you get a notification when money moves, and transfers between members either complete in full or do not happen. Your wallet sits behind your own login.',
  },
  {
    q: 'Is there a minimum amount to start saving?',
    a: 'You can start with what you can spare. Each plan shows its own amount rules inside the app before you confirm, so check the plan details when you choose one.',
  },
  {
    q: 'How do I contact TAKE A STEP support?',
    a: 'Open the Contact us page, fill in the short form and tell us what you need. You can also read the Support page for answers to common questions about your wallet, plans and purchases.',
  },
]
