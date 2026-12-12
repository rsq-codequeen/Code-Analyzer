import ast
import csv
import numpy as np

from features import FEATURE_NAMES, extract_function_features

# 40 Clean, idiomatic Python functions (Label = 0)
CLEAN_FUNCTIONS = [
    """
def add_numbers(a, b):
    return a + b
""",
    """
def calculate_discount(price, rate):
    if price < 0 or rate < 0:
        raise ValueError("Invalid price or rate")
    return round(price * (1.0 - rate), 2)
""",
    """
def sum_scores(scores):
    return sum(scores)
""",
    """
def format_user_label(user):
    name = user.get("name", "Guest")
    role = user.get("role", "member")
    return f"{name} ({role})"
""",
    """
def filter_active_items(items):
    return [item for item in items if item.get("active")]
""",
    """
def index_items(items):
    return [(idx, item) for idx, item in enumerate(items)]
""",
    """
def append_tag(tag, tags=None):
    if tags is None:
        tags = []
    tags.append(tag)
    return tags
""",
    """
def safe_divide(numerator, denominator):
    if denominator == 0:
        return 0.0
    return numerator / denominator
""",
    """
def parse_port(raw_value, default=8080):
    try:
        return int(raw_value)
    except (TypeError, ValueError):
        return default
""",
    """
def clamp_value(val, low, high):
    return max(low, min(val, high))
""",
    """
def get_average(values):
    if not values:
        return 0.0
    return sum(values) / len(values)
""",
    """
def normalize_email(email):
    return email.strip().lower()
""",
    """
def is_valid_username(username):
    return 3 <= len(username) <= 20 and username.isalnum()
""",
    """
def merge_configs(base, override):
    result = dict(base)
    result.update(override)
    return result
""",
    """
def count_words(text):
    return len(text.split())
""",
    """
def find_first_even(numbers):
    for num in numbers:
        if num % 2 == 0:
            return num
    return None
""",
    """
def build_lookup(records):
    return {rec["id"]: rec for rec in records if "id" in rec}
""",
    """
def compute_tax(amount, tax_rate=0.15):
    return round(amount * tax_rate, 2)
""",
    """
def sanitize_filename(name):
    return name.strip().replace(" ", "_")
""",
    """
def split_full_name(full_name):
    parts = full_name.strip().split()
    if len(parts) < 2:
        return full_name, ""
    return parts[0], " ".join(parts[1:])
""",
    """
def has_permission(user_roles, required_role):
    return required_role in set(user_roles)
""",
    """
def chunk_list(items, size):
    if size <= 0:
        raise ValueError("Size must be positive")
    return [items[i : i + size] for i in range(0, len(items), size)]
""",
    """
def calculate_bmi(weight_kg, height_m):
    if height_m <= 0:
        return 0.0
    return round(weight_kg / (height_m ** 2), 1)
""",
    """
def extract_domain(email):
    if "@" not in email:
        return ""
    return email.split("@", 1)[1].lower()
""",
    """
def summarize_orders(orders):
    totals = [o.get("total", 0.0) for o in orders]
    return {"count": len(totals), "revenue": sum(totals)}
""",
    """
def toggle_flag(state, key):
    updated = dict(state)
    updated[key] = not bool(updated.get(key, False))
    return updated
""",
    """
def get_extension(filename):
    if "." not in filename:
        return ""
    return filename.rsplit(".", 1)[1].lower()
""",
    """
def min_max_pair(values):
    if not values:
        return None, None
    return min(values), max(values)
""",
    """
def build_query_params(params):
    return "&".join(f"{k}={v}" for k, v in params.items() if v is not None)
""",
    """
def mask_token(token):
    if len(token) <= 4:
        return "****"
    return "*" * (len(token) - 4) + token[-4:]
""",
    """
def is_palindrome(text):
    cleaned = "".join(ch.lower() for ch in text if ch.isalnum())
    return cleaned == cleaned[::-1]
""",
    """
def fahrenheit_to_celsius(f_temp):
    return round((f_temp - 32.0) * 5.0 / 9.0, 2)
""",
    """
def select_top_n(scores, n=3):
    return sorted(scores, reverse=True)[:n]
""",
    """
def safe_get_nested(data, keys, default=None):
    curr = data
    for key in keys:
        if not isinstance(curr, dict) or key not in curr:
            return default
        curr = curr[key]
    return curr
""",
    """
def unique_ordered(items):
    seen = set()
    output = []
    for item in items:
        if item not in seen:
            seen.add(item)
            output.append(item)
    return output
""",
    """
def format_duration(seconds):
    mins, secs = divmod(max(0, int(seconds)), 60)
    return f"{mins:02d}:{secs:02d}"
""",
    """
def validate_payload(payload, required):
    return [field for field in required if field not in payload]
""",
    """
def compute_weighted_sum(values, weights):
    return sum(v * w for v, w in zip(values, weights))
""",
    """
def retry_once(func):
    try:
        return func()
    except RuntimeError:
        return func()
""",
    """
def classify_score(score):
    if score >= 85:
        return "A"
    if score >= 70:
        return "B"
    return "C"
""",
]

# 40 Bug-prone / smelly Python functions needing refactoring (Label = 1)
BUGGY_FUNCTIONS = [
    """
def bad_append(item, bucket=[]):
    bucket.append(item)
    return bucket
""",
    """
def sloppy_catch(data):
    try:
        return int(data["value"])
    except:
        return -1
""",
    """
def manual_sum_loop(numbers):
    total = 0
    for n in numbers:
        total = total + n
    return total
""",
    """
def c_style_index_loop(items):
    out = []
    for i in range(len(items)):
        out.append(items[i].upper())
    return out
""",
    """
def deeply_nested_processor(orders, user, config, debug):
    if user:
        if user.get("active"):
            for order in orders:
                if order.get("valid"):
                    for line in order.get("lines", []):
                        if line.get("qty", 0) > 0:
                            print(line)
    return True
""",
    """
def unused_vars_mess(a, b, c, d):
    temp1 = a + b
    temp2 = c * 2
    unused_flag = True
    return a
""",
    """
def too_many_arguments(a, b, c, d, e, f, g):
    res = a + b + c
    if d > 0:
        res += e
    if f > 0:
        res += g
    return res
""",
    """
def nested_with_bare_except(records, enabled):
    result = []
    if enabled:
        for r in records:
            if r.get("ok"):
                try:
                    for x in r["items"]:
                        if x > 10:
                            result.append(x)
                except:
                    pass
    return result
""",
    """
def mutable_dict_cache(key, val, cache={}):
    unused_counter = 0
    cache[key] = val
    return cache
""",
    """
def double_manual_loops(arr1, arr2):
    s1 = 0
    for x in arr1:
        s1 += x
    s2 = 0
    for y in arr2:
        s2 = s2 + y
    return s1 + s2
""",
    """
def legacy_loop_and_unused(names):
    prefix = "User_"
    result = []
    for i in range(len(names)):
        result.append(names[i])
    return result
""",
    """
def bloated_validator(user, profile, settings, roles, flags, audit):
    temp_a = 1
    temp_b = 2
    if user:
        if profile:
            if settings:
                for role in roles:
                    if role in flags:
                        return True
    return False
""",
    """
def bare_except_everywhere(a, b):
    try:
        x = a / b
    except:
        x = 0
    try:
        y = int(a)
    except:
        y = 0
    return x + y
""",
    """
def mutable_set_tracker(node, visited=set()):
    if node not in visited:
        visited.add(node)
    return visited
""",
    """
def deep_if_pyramid(a, b, c, d, e):
    if a:
        if b:
            if c:
                if d:
                    if e:
                        return "ok"
    return "no"
""",
    """
def manual_sum_with_unused(values, threshold):
    extra_var = 99
    acc = 0
    for v in values:
        acc += v
    return acc
""",
    """
def range_len_nested(matrix):
    total = 0
    for i in range(len(matrix)):
        for j in range(len(matrix[i])):
            if matrix[i][j] > 0:
                total += matrix[i][j]
    return total
""",
    """
def bloated_checkout(cart, user, coupon, tax_cfg, shipping_cfg, logger):
    discount = 0
    unused_note = "pending"
    if cart:
        if user:
            for item in cart:
                if item.get("stock", 0) > 0:
                    if coupon:
                        discount += 5
    return discount
""",
    """
def risky_parser(raw_lines, defaults=[]):
    parsed = []
    for i in range(len(raw_lines)):
        try:
            parsed.append(int(raw_lines[i]))
        except:
            continue
    return parsed
""",
    """
def dead_code_heavy(x, y, z):
    alpha = x + 1
    beta = y + 2
    gamma = z + 3
    delta = alpha + beta
    return x
""",
    """
def nested_loops_and_ifs(users, groups):
    matches = []
    for u in users:
        if u.get("active"):
            for g in groups:
                if g.get("open"):
                    if u.get("group_id") == g.get("id"):
                        matches.append((u, g))
    return matches
""",
    """
def complex_dispatch(cmd, payload, headers, auth, retry, timeout):
    trace_id = "abc"
    if auth:
        if cmd == "sync":
            for item in payload:
                if item:
                    if retry > 0:
                        return True
    return False
""",
    """
def manual_accumulation_and_range(nums):
    total = 0
    for i in range(len(nums)):
        total += nums[i]
    return total
""",
    """
def brittle_loader(paths, cache={}):
    skipped = 0
    for i in range(len(paths)):
        try:
            cache[paths[i]] = True
        except:
            pass
    return cache
""",
    """
def tangled_report(rows, filters, options, user_ctx):
    if rows:
        if filters:
            for row in rows:
                if row.get("visible"):
                    for key in filters:
                        if key in row:
                            if options.get("strict"):
                                print(row[key])
    return len(rows)
""",
    """
def multi_param_smell(p1, p2, p3, p4, p5, p6, p7, p8):
    unused_local = p1 * p2
    if p3:
        if p4:
            if p5:
                if p6:
                    return p7 + p8
    return 0
""",
    """
def unguarded_eval_loop(items, bag=[]):
    for item in items:
        try:
            bag.append(eval(item))
        except:
            bag.append(None)
    return bag
""",
    """
def messy_inventory(warehouse, sku_list, flags):
    audit_log = []
    for i in range(len(sku_list)):
        if sku_list[i] in warehouse:
            if flags.get("check_qty"):
                for batch in warehouse[sku_list[i]]:
                    if batch > 0:
                        return True
    return False
""",
    """
def triple_unused_and_sum(scores, bonus):
    b1 = bonus * 1
    b2 = bonus * 2
    s = 0
    for sc in scores:
        s = s + sc
    return s
""",
    """
def over_nested_auth(req, session, db, acl):
    if req:
        if session:
            if session.get("valid"):
                for perm in acl:
                    if perm in session.get("perms", []):
                        if db:
                            return True
    return False
""",
    """
def mutable_and_bare(x, store={}):
    try:
        store["last"] = x
    except:
        pass
    return store
""",
    """
def slow_indexing_filter(records, target):
    unused_tag = "v1"
    found = []
    for i in range(len(records)):
        if records[i] == target:
            found.append(i)
    return found
""",
    """
def deep_matrix_scan(grid, limit):
    count = 0
    for row in grid:
        if row:
            for cell in row:
                if cell is not None:
                    if cell > limit:
                        count += 1
    return count
""",
    """
def config_builder(host, port, user, password, db_name, ssl, timeout):
    secret_copy = password
    if host:
        if port:
            if ssl:
                if timeout > 0:
                    return f"{host}:{port}/{db_name}"
    return ""
""",
    """
def sum_and_range_combo(a_list, b_list):
    total = 0
    for x in a_list:
        total += x
    for i in range(len(b_list)):
        print(b_list[i])
    return total
""",
    """
def nested_try_bare(items, state=[]):
    for item in items:
        if item:
            try:
                if len(item) > 2:
                    state.append(item)
            except:
                pass
    return state
""",
    """
def unused_heavy_calc(n, factor, offset):
    step1 = n * factor
    step2 = step1 + offset
    step3 = step2 / 2
    step4 = step3 - 1
    return n
""",
    """
def nested_order_sync(batches, api, retries):
    if batches:
        for batch in batches:
            if batch.get("ready"):
                for tx in batch.get("txs", []):
                    if tx.get("amount", 0) > 0:
                        try:
                            api.send(tx)
                        except:
                            pass
    return True
""",
    """
def bloated_analytics(events, users, cohorts, window, tz, mode):
    scratch = {}
    if events:
        if users:
            for ev in events:
                if ev.get("type") == mode:
                    for c in cohorts:
                        if c:
                            return 1
    return 0
""",
    """
def legacy_accumulator(values, extra=[]):
    total = 0
    for i in range(len(values)):
        total = total + values[i]
    return total
""",
]


def build_training_csv(output_path: str = "training_data.csv") -> None:
    rows = []

    for label, snippets in [(0, CLEAN_FUNCTIONS), (1, BUGGY_FUNCTIONS)]:
        for idx, snippet in enumerate(snippets):
            parsed = ast.parse(snippet.strip())
            fn_node = next(
                (n for n in parsed.body if isinstance(n, ast.FunctionDef)),
                None,
            )
            if fn_node is None:
                raise ValueError(f"Snippet {idx} for label {label} has no function!")
            vec = extract_function_features(fn_node)
            rows.append(list(vec) + [label])

    data = np.array(rows, dtype=float)
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(FEATURE_NAMES + ["label"])
        for row in data:
            formatted = [round(v, 2) for v in row[:-1]] + [int(row[-1])]
            writer.writerow(formatted)

    print(f"Saved {len(data)} samples to {output_path}")
    print(f"Class balance -> Clean (0): {int((data[:, -1] == 0).sum())}, Buggy (1): {int((data[:, -1] == 1).sum())}")
    print("Feature means (Clean vs Buggy):")
    clean_mean = np.round(data[data[:, -1] == 0, :-1].mean(axis=0), 2)
    buggy_mean = np.round(data[data[:, -1] == 1, :-1].mean(axis=0), 2)
    for name, c_val, b_val in zip(FEATURE_NAMES, clean_mean, buggy_mean):
        print(f"  {name:<18} Clean: {c_val:<6} | Buggy: {b_val:<6}")


if __name__ == "__main__":
    build_training_csv()