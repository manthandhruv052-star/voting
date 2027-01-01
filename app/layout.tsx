import "@fontsource-variable/outfit/wght.css";
import "@fontsource-variable/nunito-sans/wght.css";
import "./style.css";
export const metadata = {
  title: "School Elections | Voting Station",
  robots: { index: false, follow: false, nocache: true },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
