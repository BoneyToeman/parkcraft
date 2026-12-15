# ParkCraft — Disney World & Disneyland Trip Calculator + Dynamic Itinerary Builder

A \$0/month static web app built with React, TypeScript, and Vite:
- **Free Lead Magnet:** Walt Disney World & Disneyland Trip Cost, Lightning Lane ROI, and Dining Plan Worth-It Calculator.
- **\$19 One-Time Pro Unlock:** Dynamic park-day itinerary builder for all 6 parks with live time-shifts (`+15m`, `+30m`, `+60m`), Rain/Heat indoor swaps, Ride-Down swaps, and printable/PDF cheat sheets.

## Deploy to Vercel or Netlify (\$0/month)
1. Import this GitHub repository into **Vercel** or **Netlify** (framework preset: **Vite**, build command: `npm run build`, output directory: `dist`).
2. In **Stripe Dashboard → Payment Links**, create a **\$19 one-time** product and set the post-payment redirect URL to:
   `https://your-site.vercel.app/?unlocked=true`
3. Add `VITE_STRIPE_PAYMENT_LINK` in your Vercel/Netlify Environment Variables and redeploy.

## Local Development
```bash
npm install
npm run dev
```
