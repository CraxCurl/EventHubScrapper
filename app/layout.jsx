import './globals.css';

export const metadata = {
  title: 'VITC Event Radar',
  description: 'Live VIT Chennai event discovery',
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
