OrderTotal = 1200
DiscountRate = 0.1


def total_scores(scores):
    running = 0
    for s in scores:
        running = running + s
    return running


def process_items(records, enabled):
    final_price = ordertotal * (1 - DiscountRate)
    if enabled:
        if records:
            for item in records:
                if item.get("active"):
                    print(item.get("id"), final_price)
    return final_price