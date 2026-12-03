# Data gap report

Generated 2026-12-03 by `scripts/gap_report.mjs` from the local database (read-only). 268 sights, 270 restaurants.

## Summary

- **Sights with no restaurant at all within 60 km** (the planner's meal radius): 9.
- Sights with no **halal** restaurant within 60 km: 9.
- Sights with no **vegetarian** restaurant within 60 km: 54.
- Sights with no **halal + vegetarian** restaurant within 60 km: 61.
- **States where a filter leaves fewer than 3 restaurants:** Kedah, Kelantan, Labuan, Negeri Sembilan, Perlis, Perak, Terengganu.
- **Coordinates outside the place's own state:** 15.
- **Places more than 25 km from the rest of their city:** 6.
- **Possible duplicates:** 2.
- **Sights without transit info:** 142 of 268.
- **Restaurants with halal status unknown:** 143 of 270 (JAKIM-certified: 7).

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
| Kedah | Zahir Mosque | Alor Setar | 5 | 5 | 0 | 0 | Pekan Rabu Food Stalls (0 km) |
| Kedah | Menara Alor Setar (Alor Setar Tower) | Alor Setar | 5 | 5 | 0 | 0 | Alor Setar Night Market (1 km) |
| Kedah | Bujang Valley Archaeological Museum | Merbok | 5 | 5 | 0 | 0 | Sungai Petani Night Market (15 km) |
| Kedah | Gunung Jerai (Kedah Peak) | Merbok | 5 | 5 | 0 | 0 | Sungai Petani Night Market (18 km) |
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
| Pahang | Taman Negara | Kuala Tahan | 0 | 0 | 0 | 0 | Temerloh Ikan Patin Restaurants (104 km) |
| Pahang | Genting Highlands | Genting Highlands | 0 | 0 | 0 | 0 | Temerloh Ikan Patin Restaurants (69 km) |
| Pahang | Pulau Tioman | Rompin | 0 | 0 | 0 | 0 | Teluk Cempedak Seafood Stalls (142 km) |
| Pahang | Fraser's Hill | Raub | 0 | 0 | 0 | 0 | Temerloh Ikan Patin Restaurants (81 km) |
| Pahang | Tasik Chini | Pekan | 1 | 1 | 0 | 0 | Temerloh Ikan Patin Restaurants (56 km) |
| Perlis | Gua Kelam (Kelam Cave) | Kaki Bukit | 8 | 8 | 0 | 0 | Wang Kelian Sunday Market Stalls (8 km) |
| Perlis | Perlis State Park (Wang Kelian) | Wang Kelian | 8 | 8 | 0 | 0 | Wang Kelian Sunday Market Stalls (0 km) |
| Perlis | Kota Kayang Museum | Kangar | 8 | 8 | 0 | 0 | Medan Selera Kangar (1 km) |
| Perlis | Masjid Alwi (Perlis State Mosque) | Kangar | 8 | 8 | 0 | 0 | Pasar Besar Kangar Food Stalls (0 km) |
| Perlis | Perlis Snake and Reptile Farm | Kangar | 8 | 8 | 0 | 0 | Arau Roadside Stalls (3 km) |
| Perlis | Kuala Perlis Jetty and Waterfront | Kuala Perlis | 8 | 8 | 0 | 0 | Kuala Perlis Laksa Stall (0 km) |
| Perak | Belum-Temengor Rainforest | Gerik | 0 | 0 | 0 | 0 | Kuala Kangsar Laksa Stalls (90 km) |
| Perak | Pangkor Island (Teluk Nipah) | Pangkor | 1 | 1 | 0 | 0 | Pangkor Island Seafood Stalls (1 km) |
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
| Sarawak | Niah National Park (Niah Caves) | Miri | 0 | 0 | 0 | 0 | Miri Waterfront Night Market (68 km) |
| Sarawak | Batang Ai National Park | Lubok Antu | 0 | 0 | 0 | 0 | Sri Aman Night Market (65 km) |
| Sarawak | Tua Pek Kong Temple, Sibu | Sibu | 3 | 3 | 0 | 0 | Sibu Night Market (0 km) |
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
| Kedah | 10 | 12 | 12 | **2** | **2** | 0 | 10 | 1 |
| Kelantan | 10 | 12 | 12 | **0** | **0** | 0 | 0 | 10 |
| Kuala Lumpur | 30 | 30 | 19 | 14 | 11 | 1 | 11 | 29 |
| Labuan | 6 | 8 | 8 | **1** | **1** | 0 | 8 | 0 |
| Melaka | 30 | 25 | 17 | 12 | 9 | 0 | 14 | 26 |
| Negeri Sembilan | 10 | 4 | 3 | **1** | **1** | 0 | 2 | 2 |
| Pahang | 10 | 7 | 6 | 4 | 4 | 0 | 5 | 1 |
| Putrajaya | 6 | 8 | 8 | 3 | 3 | 6 | 1 | 0 |
| Perlis | 6 | 8 | 8 | **0** | **0** | 0 | 7 | 1 |
| Penang | 30 | 30 | 19 | 6 | 5 | 0 | 9 | 30 |
| Perak | 10 | 12 | 9 | **1** | **1** | 0 | 6 | 4 |
| Sabah | 30 | 30 | 23 | 6 | 4 | 0 | 23 | 5 |
| Selangor | 10 | 12 | 7 | 5 | 5 | 0 | 4 | 4 |
| Sarawak | 30 | 30 | 30 | 14 | 14 | 0 | 29 | 3 |
| Terengganu | 10 | 12 | 12 | **0** | **0** | 0 | 1 | 10 |

Bold: fewer than 3, so a user with that need gets almost nothing in that state.

## C. Coordinates outside the place's own state

Checked against the simplified Natural Earth state shapes; coastal places up to 8 km off are not listed.

| Kind | Name | State | City | Lat, lng | Problem |
|---|---|---|---|---|---|
| sight | Batu Caves | Kuala Lumpur | Gombak (Kuala Lumpur border) | 3.2379, 101.684 | inside Selangor, 1 km from Kuala Lumpur |
| sight | Pulau Tioman | Pahang | Rompin | 2.8, 104.15 | inside Johor, 58 km from Pahang |
| sight | Pulau Besar | Johor | Mersing | 2.46, 103.987 | 12 km outside Johor (sea or another country) |
| sight | Pulau Ketam | Selangor | Klang | 3.026, 101.26 | 11 km outside Selangor (sea or another country) |
| sight | Manukan Island | Sabah | Kota Kinabalu | 5.9753, 115.9967 | 9 km outside Sabah (sea or another country) |
| sight | Sipadan Island | Sabah | Semporna | 4.1148, 118.6285 | 29 km outside Sabah (sea or another country) |
| sight | Mabul Island | Sabah | Semporna | 4.248, 118.631 | 15 km outside Sabah (sea or another country) |
| sight | Similajau National Park | Sarawak | Bintulu | 3.5333, 113.2 | 10 km outside Sarawak (sea or another country) |
| sight | Pulau Redang | Terengganu | Redang | 5.78, 103.01 | 27 km outside Terengganu (sea or another country) |
| sight | Pulau Perhentian | Terengganu | Besut | 5.9, 102.75 | 18 km outside Terengganu (sea or another country) |
| restaurant | Alamanda Food Court | Putrajaya | Putrajaya | 2.93, 101.67 | inside Selangor, 0 km from Putrajaya |
| restaurant | Kenny Rogers Roasters (Alamanda) | Putrajaya | Putrajaya | 2.9299, 101.6699 | inside Selangor, 0 km from Putrajaya |
| restaurant | The Chicken Rice Shop (Alamanda) | Putrajaya | Putrajaya | 2.9302, 101.6698 | inside Selangor, 0 km from Putrajaya |
| restaurant | Marrybrown (Alamanda) | Putrajaya | Putrajaya | 2.9296, 101.6697 | inside Selangor, 0 km from Putrajaya |
| restaurant | Pulau Ketam Seafood Restaurants | Selangor | Klang | 3.026, 101.262 | 11 km outside Selangor (sea or another country) |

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
| sight | Batu Caves (att-kul-005, Kuala Lumpur) | Batu Caves (att-sgr-001, Selangor) | same name, 0.0 km apart |
| sight | Pulau Besar (att-mlk-022, Melaka) | Pulau Besar (att-jhr-014, Johor) | same name, 191.8 km apart |
