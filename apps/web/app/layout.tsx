import type { Metadata, Viewport } from "next";
import "./site.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tattoo Ceylon — Custom tattooing in Colombo",
  description: "Custom tattooing in Colombo, Sri Lanka.",
  keywords: ["Tattoo Ceylon", "tattoo studio Colombo", "custom tattoos", "fine line tattoo", "blackwork tattoo"],
  openGraph: {
    title: "Tattoo Ceylon — Custom tattooing in Colombo",
    description: "Custom tattooing in Colombo, Sri Lanka.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0A08",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,500;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
