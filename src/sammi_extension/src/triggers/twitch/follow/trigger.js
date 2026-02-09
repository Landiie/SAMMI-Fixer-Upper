SAMMI.trigger(6, {
  trigger_data: {
    user_name: eventData.user_login,
    raw_data: eventData,
    display_name: eventData.user_name,
    user_id: eventData.user_id,
    followed_at: eventData.followed_at,
  },
});
