import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import './globals.css'
import { ThemeProvider } from '@/lib/theme-context'
import { SplashScreen } from '@/components/SplashScreen'
import { AppUpdater } from '@/components/AppUpdater'
import { NavProgress } from '@/components/NavProgress'

export const metadata: Metadata = {
  title: 'Orbit Constructions',
  description: 'Orbit Constructions — Plataforma de gestão de equipes',
  manifest: '/manifest.json',
  applicationName: 'Orbit Constructions',
  appleWebApp: {
    capable: true,
    title: 'Orbit Constructions',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: '/icon-192.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F5F7' },
    { media: '(prefers-color-scheme: dark)', color: '#111113' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning because the inline script may add class="dark"
    // before React hydrates, causing a server/client class mismatch.
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* Apply saved theme before first paint to prevent flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('orbit-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
        {/* iOS app: the native shell usually insets the page, but after some screen
            changes the iPhone moves the page behind the clock or the home bar
            (the page then measures 59 or 34pt taller). --sat/--sab follow
            what is really behind the page, so the bars always clear them. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var C=window.Capacitor,W=window.webkit;if((C&&(C.isNativePlatform&&C.isNativePlatform()||C.getPlatform&&C.getPlatform()==='ios'))||(W&&W.messageHandlers&&W.messageHandlers.bridge)){var d=document.documentElement;if(/OrbitFullScreen/.test(navigator.userAgent)){d.classList.add('cap-full')}else{d.classList.add('cap-inset')};var lab=d.classList.contains('cap-inset');var launch=false;try{var ne=performance.getEntriesByType&&performance.getEntriesByType('navigation')[0];launch=!!ne&&ne.type==='navigate'&&!document.referrer}catch(x){}try{if(sessionStorage.getItem('orbit-boot-pending')){sessionStorage.removeItem('orbit-boot-pending');window.__orbitLaunch=1}else if(launch){window.__orbitLaunch=1}}catch(x){}if(lab){d.classList.add('orbit-lab');try{if(launch&&localStorage.getItem('orbit-theme')!=='dark'&&!window.__orbitBootDone){sessionStorage.setItem('orbit-boot-pending','1');sessionStorage.setItem('orbit-strip-last',String(Date.now()));sessionStorage.removeItem('orbit-strip-off');sessionStorage.removeItem('orbit-strip-n');window.__orbitLaunch=0;window.__orbitReloading=1;location.reload()}}catch(x){}}var pr=null,env=function(){if(!document.body)return null;if(!pr){pr=document.createElement('div');pr.style.cssText='position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';document.body.appendChild(pr)}var c=getComputedStyle(pr);return[parseFloat(c.paddingTop)||0,parseFloat(c.paddingBottom)||0]};var near=function(a,b){return Math.abs(a-b)<4};var fix=function(){try{if(window.__oreload||window.__orbitReloading||!lab||localStorage.getItem('orbit-theme')==='dark'||sessionStorage.getItem('orbit-strip-off')||document.visibilityState!=='visible')return;var a=document.activeElement;if(a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA'||a.isContentEditable))return;var now=Date.now(),last=+sessionStorage.getItem('orbit-strip-last')||0;if(now-last<10000){sessionStorage.setItem('orbit-strip-off','1');return}var n=+sessionStorage.getItem('orbit-strip-n')||0;if(n>=8)return;clearTimeout(window.__osr);window.__osr=setTimeout(function(){try{if(d.style.getPropertyValue('--sat')!=='0px'||d.style.getPropertyValue('--sab')!=='0px')return;var a2=document.activeElement;if(a2&&(a2.tagName==='INPUT'||a2.tagName==='TEXTAREA'||a2.isContentEditable))return;sessionStorage.setItem('orbit-strip-n',String(n+1));sessionStorage.setItem('orbit-strip-last',String(Date.now()));var v=document.createElement('div');v.style.cssText='position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.85)';v.innerHTML='<span style="width:28px;height:28px;border-radius:50%;border:3px solid rgba(193,18,31,0.25);border-top-color:#C1121F;animation:osp .7s linear infinite"></span><style>@keyframes osp{to{transform:rotate(360deg)}}</style>';window.__oreload=1;document.body.appendChild(v);setTimeout(function(){location.reload()},150)}catch(x){}},700)}catch(x){}};var h=function(){var ih=window.innerHeight;d.style.setProperty('--app-h',ih+'px');if(!d.classList.contains('cap-inset'))return;var e=env();if(!e)return;var t=e[0],b=e[1];var full=window.innerWidth<=ih?Math.max(screen.width,screen.height):Math.min(screen.width,screen.height);var inside=t+b-(full-ih),st=null,sb=null;if(near(inside,0)){st=0;sb=0}else if(near(inside,t+b)){st=t;sb=b}else if(near(inside,t)){st=t;sb=0}else if(near(inside,b)){st=0;sb=b}if(st!==null){d.style.setProperty('--sat',st+'px');d.style.setProperty('--sab',sb+'px');d.style.setProperty('--strip-extra',(sb===0?b:0)+'px');if(st===0&&sb===0)fix()}};h();var hs=function(){h();setTimeout(h,150);setTimeout(h,500);setTimeout(h,1200)};window.addEventListener('resize',hs);document.addEventListener('focusout',function(){setTimeout(hs,400)});document.addEventListener('visibilitychange',hs);window.addEventListener('pageshow',hs);document.addEventListener('DOMContentLoaded',h);window.addEventListener('load',h)}}catch(e){}`,
          }}
        />
        <meta name="apple-mobile-web-app-title" content="Orbit Constructions" />
        <meta name="application-name" content="Orbit Constructions" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="icon" sizes="192x192" href="/icon-192.png" type="image/png" />
        <link rel="icon" sizes="512x512" href="/icon-512.png" type="image/png" />
      </head>
      <body className="antialiased">
        <SplashScreen />
        <AppUpdater />
        <NavProgress />
        <ThemeProvider>
          {children}
        </ThemeProvider>
        <Script id="sw" strategy="afterInteractive">{`
          if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/sw.js').catch(() => {});
          }
        `}</Script>
      </body>
    </html>
  )
}
