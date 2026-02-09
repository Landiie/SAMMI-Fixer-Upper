const contributionsFilter = (contributions) => {
  const bits = [];
  const subs = [];
  const others = [];
  for (const contribution of contributions) {
    switch (contribution.type) {
      case "bits": {
        bits.push(contribution);
        break;
      }
      case "subscription": {
        subs.push(contribution);
        break;
      }
      case "other": {
        others.push(contribution);
        break;
      }
      default: {
        break;
      }
    }
  }
  return { bits, subs, others };
};

const topContributions = contributionsFilter(eventData.top_contributions);

SAMMI.trigger(17, {
  type: 1,
  trigger_data: {
    all_time_high_total_progress: eventData.all_time_high_total, //* new
    all_time_high_level: eventData.all_time_high_level, //* new
    current_goal: eventData.goal,
    current_level: eventData.level,
    event: "begin",
    expires_at: eventData.expires_at,
    from_channel_display_name: eventData.broadcaster_user_name, //* new
    from_channel_id: eventData.broadcaster_user_id,
    from_channel_user_name: eventData.broadcaster_user_login, //* new
    goal_progress: eventData.progress,
    id: eventData.id,
    is_golden_kappa_train: eventData.type === "golden_kappa",
    is_shared_train: eventData.is_shared_train, //* new
    //last_contribution: "?", //! lost in v2, doesn't exist. has to be removed.
    raw_data: eventData,
    started_at: eventData.started_at,
    shared_train_participants: eventData.shared_train_participants ?? undefined, //* new
    top_bits_contribution: topContributions.bits[0] ?? {},
    top_other_contribution: topContributions.others[0] ?? {},
    top_subscription_contribution: topContributions.subs[0] ?? {},
    top_contributions: eventData.top_contributions,
    total_progress: eventData.total,
    train_type: eventData.type, //* new
    //trigger_type // automatically supplied
    type: 1, //should've been copied over from trigger conditions object, but doing it explicitly for safety
  },
});
