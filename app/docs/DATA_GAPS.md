# Data gap report

Generated 2026-12-03 by `scripts/gap_report.mjs` from the local database (read-only). 280 sights, 325 restaurants.

## Summary

- **Sights with no restaurant at all within 60 km** (the planner's meal radius): 3.
- Sights with no **halal** restaurant within 60 km: 3.
- Sights with no **vegetarian** restaurant within 60 km: 46.
- Sights with no **halal + vegetarian** restaurant within 60 km: 53.
- **States where a filter leaves fewer than 3 restaurants:** Kelantan, Labuan, Perlis, Terengganu.
- **Coordinates outside the place's own state:** 22.
- **Places more than 25 km from the rest of their city:** 6.
- **Possible duplicates:** 1.
- **Sights without transit info:** 152 of 280.
- **Restaurants with halal status unknown:** 186 of 325 (JAKIM-certified: 7).

## A. Sights with a meal gap (no restaurant within 60 km)

Counts are restaurants in the same state within 60 km: any / halal / vegetarian / halal + vegetarian. The nearest restaurant is what the planner now offers as "far" (up to 150 km).

| State | Sight | City | Any | Halal | Veg | Both | Nearest restaurant (any) |
|---|---|---|---|---|---|---|---|
| Johor | Pulau Rawa | Mersing | 1 | 1 | 0 | 0 | Mersing Jetty Seafood Stalls (8 km) |
| Johor | Pulau Besar | Mersing | 2 | 2 | 0 | 0 | Mersing Jetty Seafood Stalls (17 km) |
| Johor | Endau-Rompin National Park | Mersing/Segamat | 2 | 2 | 0 | 0 | Segamat Hainanese Kopitiam (51 km) |
| Johor | Gunung Ledang National Park | Tangkak | 5 | 5 | 0 | 0 | Segamat Hainanese Kopitiam (28 km) |
| Johor | Sultan Abu Bakar Building, Muar | Muar | 7 | 7 | 0 | 0 | Mee Bandung Muar Stalls (0 km) |
| Johor | Tanjung Emas Muar Esplanade | Muar | 7 | 7 | 0 | 0 | Medan Selera Tanjung Emas (0 km) |
| Johor | Sultan Ibrahim Jamek Mosque, Muar | Muar | 7 | 7 | 0 | 0 | Muar Satay Stalls (0 km) |
| Kelantan | Gunung Stong State Park and Jelawang Waterfall | Dabong | 1 | 1 | 0 | 0 | Medan Selera Gua Musang (56 km) |
| Kelantan | Gua Musang Limestone Hills and Caves | Gua Musang | 1 | 1 | 0 | 0 | Medan Selera Gua Musang (0 km) |
| Kelantan | Pasar Besar Siti Khadijah | Kota Bharu | 11 | 11 | 0 | 0 | Medan Selera Pasar Siti Khadijah (0 km) |
| Kelantan | Wat Phothivihan | Tumpat | 11 | 11 | 0 | 0 | Gerai Makanan Pekan Tumpat (2 km) |
| Kelantan | Istana Jahar (Kelantan Royal Customs Museum) | Kota Bharu | 11 | 11 | 0 | 0 | Gerai Makanan Bazaar Buluh Kubu (0 km) |
| Kelantan | Masjid Muhammadi | Kota Bharu | 11 | 11 | 0 | 0 | Medan Selera Pasar Siti Khadijah (0 km) |
| Kelantan | Masjid Kampung Laut | Kota Bharu (Nilam Puri) | 11 | 11 | 0 | 0 | Gerai Sarapan Kubang Kerian (13 km) |
| Kelantan | Pantai Cahaya Bulan (PCB) | Kota Bharu | 11 | 11 | 0 | 0 | Gerai Makanan Pantai Cahaya Bulan (0 km) |
| Kelantan | Kraftangan Kelantan (Craft Centre: Batik, Songket and Wau) | Kota Bharu | 11 | 11 | 0 | 0 | Nasi Kerabu Mek Yah (0 km) |
| Kelantan | Istana Batu (Royal Museum) | Kota Bharu | 11 | 11 | 0 | 0 | Gerai Makanan Bazaar Buluh Kubu (0 km) |
| Pahang | Tasik Chini | Pekan | 1 | 1 | 0 | 0 | Temerloh Ikan Patin Restaurants (56 km) |
| Pahang | Pulau Tioman | Rompin | 6 | 6 | 0 | 0 | Delima (1 km) |
| Perlis | Gua Kelam (Kelam Cave) | Kaki Bukit | 8 | 8 | 0 | 0 | Wang Kelian Sunday Market Stalls (8 km) |
| Perlis | Perlis State Park (Wang Kelian) | Wang Kelian | 8 | 8 | 0 | 0 | Wang Kelian Sunday Market Stalls (0 km) |
| Perlis | Kota Kayang Museum | Kangar | 8 | 8 | 0 | 0 | Medan Selera Kangar (1 km) |
| Perlis | Masjid Alwi (Perlis State Mosque) | Kangar | 8 | 8 | 0 | 0 | Pasar Besar Kangar Food Stalls (0 km) |
| Perlis | Perlis Snake and Reptile Farm | Kangar | 8 | 8 | 0 | 0 | Arau Roadside Stalls (3 km) |
| Perlis | Kuala Perlis Jetty and Waterfront | Kuala Perlis | 8 | 8 | 0 | 0 | Kuala Perlis Laksa Stall (0 km) |
| Perak | Belum-Temengor Rainforest | Gerik | 2 | 2 | 0 | 0 | Belum Cafeteria (8 km) |
| Sabah | Danum Valley Conservation Area | Lahad Datu | 0 | 0 | 0 | 0 | Tawau Town Market stalls (80 km) |
| Sabah | Tabin Wildlife Reserve | Lahad Datu | 0 | 0 | 0 | 0 | Semporna Night Market (93 km) |
| Sabah | Sipadan Island | Semporna | 1 | 1 | 0 | 0 | Semporna Night Market (41 km) |
| Sabah | Mabul Island | Semporna | 1 | 1 | 0 | 0 | Semporna Night Market (26 km) |
| Sabah | Tawau Hills Park | Tawau | 2 | 2 | 0 | 0 | Tawau Town Market stalls (16 km) |
| Sabah | Tip of Borneo | Kudat | 2 | 1 | 0 | 0 | Kudat Town kopitiam (14 km) |
| Sabah | Sepilok Orangutan Rehabilitation Centre | Sandakan | 4 | 3 | 1 | 0 | Sim-Sim Water Village seafood (17 km) |
| Sabah | Bornean Sun Bear Conservation Centre | Sandakan | 4 | 3 | 1 | 0 | Sim-Sim Water Village seafood (17 km) |
| Sabah | Sepilok Rainforest Discovery Centre | Sandakan | 4 | 3 | 1 | 0 | Sim-Sim Water Village seafood (18 km) |
| Sabah | Lower Kinabatangan Wildlife Sanctuary | Sukau | 4 | 3 | 1 | 0 | Sandakan Central Market stalls (45 km) |
| Sabah | Sandakan Heritage Trail | Sandakan | 4 | 3 | 1 | 0 | English Tea House & Restaurant (0 km) |
| Sabah | Sandakan Memorial Park | Sandakan | 4 | 3 | 1 | 0 | Sim-Sim Water Village seafood (1 km) |
| Sabah | Puu Jih Shih Buddhist Temple | Sandakan | 4 | 3 | 1 | 0 | Sim-Sim Water Village seafood (2 km) |
| Selangor | Sekinchan Paddy Fields | Sekinchan | 4 | 1 | 0 | 0 | Sekinchan Seafood Restaurants (1 km) |
| Sarawak | Batang Ai National Park | Lubok Antu | 0 | 0 | 0 | 0 | Sri Aman Night Market (65 km) |
| Sarawak | Tua Pek Kong Temple, Sibu | Sibu | 3 | 3 | 0 | 0 | Sibu Night Market (0 km) |
| Sarawak | Niah National Park (Niah Caves) | Miri | 4 | 4 | 0 | 0 | Family Cafe (7 km) |
| Terengganu | Pulau Perhentian | Besut | 3 | 3 | 0 | 0 | Gerai Makanan Kuala Besut Jetty (23 km) |
| Terengganu | Tasik Kenyir (Kenyir Lake) | Hulu Terengganu | 8 | 8 | 0 | 0 | Gerai Makanan Kuala Berang (Kenyir) (33 km) |
| Terengganu | Taman Tamadun Islam (Islamic Civilisation Park) and Masjid Kristal | Kuala Terengganu | 10 | 10 | 0 | 0 | Medan Selera Batu Buruk (2 km) |
| Terengganu | Terengganu State Museum | Kuala Terengganu | 10 | 10 | 0 | 0 | Nasi Dagang Atas Tol (0 km) |
| Terengganu | Pulau Redang | Redang | 10 | 10 | 0 | 0 | Restoran Seafood Merang Jetty (30 km) |
| Terengganu | Pulau Kapas | Marang | 10 | 10 | 0 | 0 | Gerai Satar Marang (7 km) |
| Terengganu | Setiu Wetlands | Setiu | 10 | 10 | 0 | 0 | Gerai Makanan Setiu (15 km) |
| Terengganu | Masjid Terapung (Floating Mosque) | Kuala Terengganu | 11 | 11 | 0 | 0 | Nasi Dagang Pak Malau (4 km) |
| Terengganu | Pasar Payang (Payang Market) | Kuala Terengganu | 11 | 11 | 0 | 0 | Medan Selera Pasar Payang (0 km) |
| Terengganu | Chinatown Kuala Terengganu (Kampung Cina) | Kuala Terengganu | 11 | 11 | 0 | 0 | Kopitiam Jalan Bendahara (Chinatown KT) (0 km) |

## B. Per state

| State | Sights | Restaurants | Halal-filter | Vegetarian | Halal + veg | JAKIM | Halal unknown | Sights with transit |
|---|---|---|---|---|---|---|---|---|
| Johor | 30 | 30 | 23 | 7 | 7 | 0 | 13 | 0 |
| Kedah | 13 | 14 | 14 | 6 | 6 | 0 | 12 | 2 |
| Kelantan | 10 | 12 | 12 | **0** | **0** | 0 | 0 | 10 |
| Kuala Lumpur | 30 | 30 | 19 | 14 | 11 | 1 | 11 | 29 |
| Labuan | 6 | 8 | 8 | **2** | **2** | 0 | 8 | 0 |
| Melaka | 30 | 25 | 17 | 12 | 9 | 0 | 14 | 26 |
| Negeri Sembilan | 10 | 13 | 10 | 3 | 3 | 0 | 8 | 2 |
| Pahang | 14 | 39 | 32 | 8 | 7 | 0 | 28 | 2 |
| Putrajaya | 6 | 8 | 8 | 3 | 3 | 6 | 1 | 0 |
| Perlis | 6 | 8 | 8 | **0** | **0** | 0 | 7 | 1 |
| Penang | 30 | 30 | 19 | 9 | 8 | 0 | 9 | 30 |
| Perak | 12 | 20 | 17 | 7 | 7 | 0 | 14 | 4 |
| Sabah | 30 | 30 | 23 | 9 | 7 | 0 | 23 | 5 |
| Selangor | 13 | 12 | 7 | 5 | 5 | 0 | 4 | 4 |
| Sarawak | 30 | 34 | 34 | 14 | 14 | 0 | 33 | 3 |
| Terengganu | 10 | 12 | 12 | **0** | **0** | 0 | 1 | 10 |

Bold: fewer than 3, so a user with that need gets almost nothing in that state.

## C. Coordinates outside the place's own state

Checked against the simplified Natural Earth state shapes; coastal places up to 8 km off are not listed.

| Kind | Name | State | City | Lat, lng | Problem |
|---|---|---|---|---|---|
| sight | Pulau Tioman | Pahang | Rompin | 2.8, 104.15 | inside Johor, 58 km from Pahang |
| sight | Pulau Besar | Johor | Mersing | 2.46, 103.987 | 12 km outside Johor (sea or another country) |
| sight | Pulau Ketam | Selangor | Klang | 3.026, 101.26 | 11 km outside Selangor (sea or another country) |
| sight | Manukan Island | Sabah | Kota Kinabalu | 5.9753, 115.9967 | 9 km outside Sabah (sea or another country) |
| sight | Sipadan Island | Sabah | Semporna | 4.1148, 118.6285 | 29 km outside Sabah (sea or another country) |
| sight | Mabul Island | Sabah | Semporna | 4.248, 118.631 | 15 km outside Sabah (sea or another country) |
| sight | Similajau National Park | Sarawak | Bintulu | 3.5333, 113.2 | 10 km outside Sarawak (sea or another country) |
| sight | Pulau Redang | Terengganu | Redang | 5.78, 103.01 | 27 km outside Terengganu (sea or another country) |
| sight | Pulau Perhentian | Terengganu | Besut | 5.9, 102.75 | 18 km outside Terengganu (sea or another country) |
| sight | Sky Mirror (Kuala Selangor) | Selangor | Kuala Selangor | 3.20934, 101.18689 | 13 km outside Selangor (sea or another country) |
| sight | Pulau Payar Marine Park | Kedah | off Langkawi | 6.06253, 100.04 | 28 km outside Kedah (sea or another country) |
| restaurant | Alamanda Food Court | Putrajaya | Putrajaya | 2.93, 101.67 | inside Selangor, 0 km from Putrajaya |
| restaurant | Kenny Rogers Roasters (Alamanda) | Putrajaya | Putrajaya | 2.9299, 101.6699 | inside Selangor, 0 km from Putrajaya |
| restaurant | The Chicken Rice Shop (Alamanda) | Putrajaya | Putrajaya | 2.9302, 101.6698 | inside Selangor, 0 km from Putrajaya |
| restaurant | Marrybrown (Alamanda) | Putrajaya | Putrajaya | 2.9296, 101.6697 | inside Selangor, 0 km from Putrajaya |
| restaurant | Pulau Ketam Seafood Restaurants | Selangor | Klang | 3.026, 101.262 | 11 km outside Selangor (sea or another country) |
| restaurant | Bushman | Pahang | Juara, Pulau Tioman | 2.79179, 104.20271 | inside Johor, 64 km from Pahang |
| restaurant | De Sanosa | Pahang | Pulau Tioman | 2.79311, 104.20296 | inside Johor, 64 km from Pahang |
| restaurant | Delima | Pahang | Tekek, Pulau Tioman | 2.81078, 104.14654 | 58 km outside Pahang (sea or another country) |
| restaurant | Featherlight Restaurant | Pahang | Pulau Tioman | 2.81634, 104.15527 | 59 km outside Pahang (sea or another country) |
| restaurant | Riverside | Pahang | Pulau Tioman | 2.81846, 104.15818 | 60 km outside Pahang (sea or another country) |
| restaurant | Esmilksso Café | Pahang | Pulau Tioman | 2.78526, 104.11973 | 55 km outside Pahang (sea or another country) |

## D. Far from the rest of their city (more than 25 km from the city's median point)

Either the city name or the coordinates are probably wrong.

| Kind | Name | State | City | Distance |
|---|---|---|---|---|
| sight | Gunung Mulu National Park | Sarawak | Miri | 101 km |
| sight | Niah National Park (Niah Caves) | Sarawak | Miri | 69 km |
| sight | Similajau National Park | Sarawak | Bintulu | 44 km |
| sight | Annah Rais Longhouse | Sarawak | Kuching | 42 km |
| sight | Sungai Lembing Tin Mine Museum | Pahang | Kuantan | 36 km |
| restaurant | Semporna Night Market | Sabah | Semporna | 26 km |

## E. Possible duplicates

The same place twice can appear twice in one plan. Two different places can share a name (check the distance).

| Kind | First | Second | Why |
|---|---|---|---|
| sight | Pulau Besar (att-mlk-022, Melaka) | Pulau Besar (att-jhr-014, Johor) | same name, 191.8 km apart |
