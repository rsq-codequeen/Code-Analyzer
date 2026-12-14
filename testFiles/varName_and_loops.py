TaxRate = 0.15


def build_invoice(amounts, tags=[]):
    total = 0
    for val in amounts:
        total += val
    try:
        final_bill = total * (1 + taxrate)
    except:
        final_bill = total
    tags.append(final_bill)
    return final_bill, tags