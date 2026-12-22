---
keywords: [categories, tags, filter, sorting, best, popular, custom category, feed language, several languages, reputation, author reputation, hide newcomers]
---

# Categories, tags and sorting

How to tune the feed to your taste: pick categories, add your own tags and show the best of the week.

The categories and tags in the left panel apply to **Feed**, **Subscriptions**, **Articles** and **Discussed**.

[Video](video-section.md) and [Audio](audio-section.md) have their own sorting options and categories. The Home tab uses the primary feed language. If you select several languages, the app uses the interface language when it is among them. Otherwise it uses the first language in the list. The Subscriptions tab shows posts in all languages.

## Categories

A category is a set of tags on one topic: "Cars/Racing", "Science/Technology", "Travel/Architecture" and others, 20 ready-made ones in total — the same as in the old Bastyon. Their tags follow the feed language: in English "Sport" picks posts tagged `sports`, in Russian — posts tagged `спорт`. Click a category to keep only posts with its tags in the feed; click it again to deselect it. You can pick several categories — the feed shows posts from any of them. **“Reset filter”** deselects them all.

**Your own category.** Click the plus next to "Categories", enter a name and add one or more tags separated by spaces or commas. For example, name a category "Outdoors" and enter `forest, park, lake`. Posts matching any of these tags appear in your feed. Use the pencil to edit the name or tags. The cross removes the category after confirmation.

**Exclusions.** Click the minus next to a category to hide posts matching any of its tags, even when another tag matches your selection. The category name appears crossed out. Click the icon again to undo. "Reset filter" clears selections and exclusions.

Choose "Tags from category" in the post editor or Media Studio to add all its tags. Only the tags are published. Custom category names stay on your device. A post displays a category when it contains the full set of tags.

## Tags

- Choose a trending tag or click the plus next to "Trending tags" to enter your own. Click a tag again to remove it, or use "Reset tags" to clear the selection.
- Clicking an individual tag in a post filters by that tag. Temporary filters disappear when the app restarts.

**"Any tag"** is the default. Posts can match any individual tag or any of the selected categories.

With **"All tags"**, posts must contain every individual tag you selected. For example, selecting `forest` and `lake` leaves out posts tagged only `forest`. If you also select categories, posts must match at least one tag from any of those categories. Exclusions apply in both modes.

In Orbit, open "Tags" above the feed. In Classic, pick the first tag to see the switch above the tag list. Your device remembers the mode. "Reset tags" restores "Any tag".

## Best first

The **“Best first”** switch above the categories changes the feed order: instead of fresh posts it shows the best of the last week — those with the highest ratings. Categories and tags keep working.

## Feed language

The **“Feed language”** field under the **“Best first”** switch chooses the language of the posts in the feed, the tags and the recommendations. The interface language stays as it is. Changing the interface language, in the header or in the settings, switches the feed to the same language.

**Several languages.** You can tick several languages in the list — the feed shows posts in all of them. Clicking a language ticks or unticks it; the field then shows codes, for example “RU, EN, DE”. Untick them all and the feed is in the interface language again. The node picks posts by one language only, so the app asks it about each language separately and merges the answers: by time in the regular feed, by ratings in **“Best first”**, by the number of comments in **“Discussed”**. With several languages, tags, categories, recommendations and promoted posts are in the interface language if it is among the chosen ones, otherwise in the first of them.

The **“Subscriptions”** section, a person's page and their videos under a video are in all languages: you see the posts of the people you follow whatever language they write in.

In languages with few posts (Korean, Italian, Serbian) the node cannot gather a whole feed page in time. Then the app looks for posts one at a time and says above the feed that it grows slowly. If the node cannot find the next post either, the feed says so. Among several languages such a language does not stop the others: its posts just stop coming.

## Author reputation

The **“Author reputation”** field under **“Feed language”** hides posts by authors whose reputation is below the chosen one: “From 0” removes those with a negative reputation, “From 10” newcomers too, then “From 100”, “From 1,000”, “From 10,000”. **“Custom…”** opens a field for any whole number. **“Any”** shows everyone. An author's reputation is shown in their profile; people who post regularly usually have thousands.

The reputation threshold applies to **Feed**, **Articles**, **Discussed** and promoted posts. Subscriptions, Favorites, Video and Audio show posts regardless of author reputation. Your own posts are always visible.

The node does not know such a threshold (the network has its own, the same for everyone), so the app filters the posts. When almost a whole feed page is hidden, it fetches the next pages by itself; when everything is hidden for a few hundred posts in a row, the feed stops and offers **“Keep looking”**.

## Where it is remembered

The selected categories, your own categories, the **“Best first”** switch, the **“Feed language”** and the **“Author reputation”** are saved on this device and shared by all accounts on it. On another device you need to pick the filters again.

## See also

- [Feed](feed.md)
- [Search](search.md)
