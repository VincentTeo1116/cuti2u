# Demo video script (2 minutes)

Goal: show a **working product** (40%), **real-world use** (30%) and **creativity** (20%) in a clear demo (10%). Record on the live site, https://cuti2u.vincent16.workers.dev, at phone size (Chrome DevTools, 390 x 844) so it looks like the real thing. Times are targets; the narration is a suggestion.

## Before recording

- Use a fresh Chrome profile (no saved chats), signed in with Google so trips work.
- In My profile set: Halal only, allergy **Peanut**, home state **Selangor**. Language English.
- Have one saved trip with a few places (for the trips view).
- Close other tabs and notifications. Turn the system volume off.
- Do one dry run: the AI answer takes a few seconds; do not cut it, it shows the product is real.

## Script

| Time | Screen | Do | Say |
|---|---|---|---|
| 0:00 to 0:08 | Splash | Load the site. The logo and the green circle animation play. | "This is cuti2u, a Malaysia trip and food planner you can chat with, in English, Malay or Chinese." |
| 0:08 to 0:30 | Chat | Type **3 days in Kuala Lumpur** and send. Let the answer stream. Scroll through one day. | "It plans day by day from real places in our database. Every stop has its price and the nearest train, and the meals already respect my profile: halal, and no peanuts." |
| 0:30 to 0:40 | How it was made | Open "How this answer was made". | "Nothing is hidden: you can see how the question was understood, what was searched, and how results were ranked, with the exact prompts." |
| 0:40 to 0:55 | Cards + photos | Scroll to the cards. Swipe the photo strip on Batu Caves, tap it, press Play for one slide, close. | "Attractions have photos, all free-licence and credited, with a full-screen slideshow." |
| 0:55 to 1:15 | Allergy card | On a restaurant card tap **Ask the waiter**. Switch the staff language to Chinese, tap **No**. | "At the restaurant, I hand my phone to the waiter. The card explains my allergy in their language and which local dishes often hide peanuts. They just tap Yes, No or Not sure, and I see the answer in English." |
| 1:15 to 1:35 | Long weekends | Menu, **Long weekends**. Scroll to Hari Raya Aidilfitri; point at "Take leave on: Fri, 12 Mar". Tap **Plan a trip for these dates**. | "Malaysians plan around public holidays, which differ by state. From the official 2027 list it finds my long weekends, even where one day of leave makes five days off, and opens the planner on those dates." |
| 1:35 to 1:50 | Planner | Pick Penang on the map, choose airports, Plan. Show the first lines of the answer. | "Pick states on the map, add a budget, and it plans the trip, with the weather when the dates are close." |
| 1:50 to 2:00 | Trips + close | Save a place to a trip, open My trips briefly. End on the home screen. | "Save places into trips, share them, and take them anywhere. cuti2u: plan Malaysia your way, safely." |

## If something goes wrong while recording

- The AI is slow or fails: the app shows a simpler answer and says so. Keep recording: it shows the fallback works. Or cut and retake that segment.
- An answer has no restaurant card for "Ask the waiter": open the allergy card from the sidebar ("Allergy card") instead.

## Points to make in the written submission (not in the video)

- Safety rules (halal, allergens) are applied in the database query, not left to the AI.
- Three languages throughout, including the allergy card and long weekends.
- Holiday dates come from the official Prime Minister's Department list; Islamic and replacement days are labelled "expected".
- Tests: about 750 automated checks (unit, API and browser suites), including accessibility (axe) on every dialog.
