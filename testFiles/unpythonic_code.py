def format_id(uid):
    return f"USR-{uid}"


def get_active_names(users):
    names = []
    for i in range(len(users)):
        if users[i].get("active"):
            names.append(users[i]["name"])
    return names


def process_checkout(cart, user, warehouse, coupon_active):
    if cart:
        if user.get("verified"):
            for item in cart:
                if item["sku"] in warehouse:
                    if coupon_active:
                        print("Discounted:", item["sku"])
    return True