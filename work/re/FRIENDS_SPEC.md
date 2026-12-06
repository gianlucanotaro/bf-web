
## Add Friend (added)
`FriendAddTopScene` (`layout_friend_add_top`): your Player ID (`friend_id`) + the Search by ID tile. `FriendIdSearchScene` (`layout_friend_id_search`): text field, Search. The reply of `FriendSearch` also lists the caller's existing friends, so the match is the row whose `friend_id` equals the query. `FriendIdSearchFriendRequestScene` (`layout_friend_request`): the player's leader unit and stats, Request (`FriendApply`) / Cancel. Not built: random search (`FriendRandomSearchRequest` has no typed schema yet), Facebook.

## Update
Friend detail (card + Remove Friend) is built (`FriendDetailScene`, `layout_friend_detail`). Not done: favourite (`FriendFavoriteRequest` has no typed schema), friend Gifts (`layout_friend_gift_*`; needs GetGiftInfo/FixGiftInfo flows), talk/special tiles, random search (no typed schema), Facebook, wanted-gift icons, the row frame art, sphere info on helper rows, sort/filter on the friend list.
