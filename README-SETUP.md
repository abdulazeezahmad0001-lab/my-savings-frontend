# Setup (v5)

## 1. Install nothing new
No extra packages. Routing is built in (src/router.tsx). Just copy files and run `npm run dev`.

## 2. Files
ROOT:            index.html                     (replace)
public/:         robots.txt, sitemap.xml, llms.txt   (NEW)  + logo.png, ads/ad-1..4.jpg, videos/intro.mp4 (+ poster.jpg)
src/:            config.ts, router.tsx, seo.ts, App.tsx, index.css          (replace / new)
src/data/:       faqs.ts                                                     (NEW)
src/hooks/:      useRotator.ts, useScrollStage.ts, useInView.ts              (replace / new)
src/components/: Landing, Nav, Footer, HeroCopy, FeaturesHead, FlipCards, TrustSection,
                 Testimonials, Icon                                          (replace)
                 Reveal, VideoSteps, FAQ, PageHero, ContactDetails, LegalLayout (NEW)
src/pages/:      AboutPage, SupportPage, ContactPage, PrivacyPage, TermsPage, NotFoundPage (NEW)

## 3. Fill in your real details  (src/config.ts)
- SITE.email / phone / address / hours   (anything starting with "[" is a placeholder)
- SITE.url  (e.g. https://www.yourdomain.com) and SITE.social (profile links)
- CONTACT_ENDPOINT  (e.g. '/api/contact.php'): the contact form POSTs JSON there

## 4. Before going live
- In public/robots.txt, sitemap.xml, llms.txt replace YOUR-DOMAIN.com with your domain.
- Server must serve index.html for the in-site pages. On Apache add to .htaccess:
      RewriteEngine On
      RewriteRule ^(about|support|contact|privacy-policy|terms-and-conditions)/?$ /index.html [L]
  (/register and /login stay as your PHP pages.)
- Review the Privacy Policy and Terms text with a lawyer. Replace the sample testimonials.
