# Waiter allergy card: text to check

Every sentence the restaurant staff read, from `public/waiter-text.js`. English is the default; staff can switch to Malay or Chinese. This is safety text, so each line must be checked before release: English for plain wording, Malay and Chinese by a native speaker against the English.

How to check: mark **OK**, or write the corrected text in the last column. When a whole language is checked, set `REVIEWED.en` / `REVIEWED.ms` / `REVIEWED.zh` in `public/waiter-text.js` to the date and the reviewer's name. Until then the unit test lists it as a to-do.

Things to look at:
- Natural, polite wording a waiter understands at a glance
- Malaysian food names (for example 峇拉煎 for belacan, 江鱼仔 for ikan bilis, 石栗 for candlenut)
- Whether the "often found in" lists are right for Malaysian cooking

## Sentences

| Key | English | Bahasa Melayu | 中文 | OK / correction |
|---|---|---|---|---|
| title | Please check my food | Tolong semak makanan saya | 请帮我确认食物 | |
| allergic | I am allergic to: | Saya alah kepada: | 我对以下食物过敏： | |
| often | Often found in: | Selalu ada dalam: | 常见于： | |
| severe | Even a small amount can make me very ill. Please do not use the same oil, wok or utensils. | Sedikit pun boleh membuatkan saya sakit teruk. Tolong jangan guna minyak, kuali atau perkakas yang sama. | 即使一点点也会让我严重不适。请不要用同一锅油、同一个锅或同样的器具。 | |
| halal | I only eat halal food: no pork, lard or alcohol, including cooking wine. | Saya hanya makan makanan halal: tiada babi, lemak babi atau arak, termasuk arak masakan. | 我只吃清真食物：不能有猪肉、猪油或酒，包括料酒。 | |
| veg | I am vegetarian: no meat, chicken, fish or seafood, including meat stock, belacan and fish sauce. | Saya vegetarian: tiada daging, ayam, ikan atau makanan laut, termasuk sup daging, belacan dan sos ikan. | 我吃素：不能有肉、鸡、鱼或海鲜，包括肉汤、峇拉煎和鱼露。 | |
| ask | Does this dish contain any of the above? | Adakah hidangan ini mengandungi mana-mana yang di atas? | 这道菜有没有含上面任何一样？ | |
| answer | Please press your answer: | Sila tekan jawapan anda: | 请按您的回答： | |
| yes | Yes | Ya | 有 | |
| no | No | Tidak | 没有 | |
| unsure | Not sure | Tidak pasti | 不确定 | |
| thanks | Thank you! | Terima kasih! | 谢谢！ | |

## Allergens: name, then "often found in"

| Allergen | English | Bahasa Melayu | 中文 | OK / correction |
|---|---|---|---|---|
| peanut (name) | Peanuts | Kacang tanah | 花生 | |
| peanut (often in) | satay peanut sauce, rojak, nasi lemak | kuah kacang satay, rojak, nasi lemak | 沙爹酱、啰惹、椰浆饭 | |
| shellfish (name) | Prawns, crab and shellfish | Udang, ketam dan kerang | 虾、蟹和贝类 | |
| shellfish (often in) | belacan, sambal, oyster sauce, dried shrimp, prawn mee soup | belacan, sambal, sos tiram, udang kering, kuah mi udang | 峇拉煎、参巴、蚝油、虾米、虾面汤 | |
| fish (name) | Fish | Ikan | 鱼 | |
| fish (often in) | ikan bilis, fish sauce, fish balls, keropok | ikan bilis, sos ikan, bebola ikan, keropok | 江鱼仔、鱼露、鱼丸、鱼饼 | |
| egg (name) | Egg | Telur | 蛋 | |
| egg (often in) | yellow noodles, kuih, roti telur, mayonnaise | mi kuning, kuih, roti telur, mayonis | 黄面、糕点、蛋煎饼、蛋黄酱 | |
| dairy (name) | Milk and dairy | Susu dan tenusu | 牛奶和奶制品 | |
| dairy (often in) | condensed milk, teh tarik, ghee, butter, cheese | susu pekat, teh tarik, minyak sapi, mentega, keju | 炼奶、拉茶、酥油、牛油、芝士 | |
| gluten (name) | Gluten (wheat) | Gluten (gandum) | 麸质（小麦） | |
| gluten (often in) | soy sauce, noodles, roti canai, frying batter | kicap, mi, roti canai, tepung goreng | 酱油、面条、印度煎饼、炸粉 | |
| soy (name) | Soy | Kacang soya | 黄豆 | |
| soy (often in) | soy sauce, tofu, taucu, tempeh | kicap, tauhu, taucu, tempe | 酱油、豆腐、豆酱、天贝 | |
| tree_nut (name) | Tree nuts (almond, cashew, candlenut) | Kekacang pokok (badam, gajus, buah keras) | 坚果（杏仁、腰果、石栗） | |
| tree_nut (often in) | candlenut in rendang and curry pastes, cashew, almond | buah keras dalam rempah rendang dan kari, gajus, badam | 仁当和咖喱香料里的石栗、腰果、杏仁 | |
| sesame (name) | Sesame | Bijan | 芝麻 | |
| sesame (often in) | sesame oil, sesame seeds on bread and kuih | minyak bijan, bijan pada roti dan kuih | 麻油、面包和糕点上的芝麻 | |

## Answer buttons

The staff tap Yes / No / Not sure, Ya / Tidak / Tidak pasti, or 有 / 没有 / 不确定. The user then sees what it means in their own app language.
