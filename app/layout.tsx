import RetirePwa from "@/components/RetirePwa";
import NotificationBridge from '@/components/notifications/NotificationBridge';
import NativeShellEnhancements from '@/components/native/NativeShellEnhancements';
import BiometricLockGate from '@/components/native/BiometricLockGate';
import "./globals.css";
import NextTopLoader from 'nextjs-toploader';
import type { Metadata, Viewport } from "next";
import ThemeProvider from '@/components/ThemeProvider';
import { WORKSPACE_NAME } from '@/lib/branding';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8f8f7' },
    { media: '(prefers-color-scheme: dark)', color: '#171917' },
  ],
};

export const metadata: Metadata = {
  title: {
    default: WORKSPACE_NAME,
    template: `%s | ${WORKSPACE_NAME}`,
  },
  description: "Attendance tracking app for THE MAKEUP STORE employees.",
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    siteName: "MUS Attendance App",
    title: "MUS Attendance App",
    description: "Attendance tracking app for THE MAKEUP STORE employees.",
  },
  twitter: {
    card: "summary_large_image",
    title: "MUS Attendance App",
    description: "Attendance tracking app for THE MAKEUP STORE employees.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <ThemeProvider>
          <NextTopLoader
            color="#704858"
            initialPosition={0.08}
            crawlSpeed={200}
            height={3}
            crawl={true}
            showSpinner={false}
            easing="ease"
            speed={200}
            shadow="0 0 8px #704858"
          />
          <main>
            {children}
          </main>
          <RetirePwa />
          <NotificationBridge />
          <NativeShellEnhancements />
          <BiometricLockGate />
        </ThemeProvider>
      </body>
    </html>
  );
}
