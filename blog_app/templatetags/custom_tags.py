from django import template

register = template.Library()

@register.filter
def get_item(dictionary, key):
    """
    Custom template filter to safely get a dictionary item by key.
    Usage in template: {{ my_dict|get_item:user.id }}
    """
    if isinstance(dictionary, dict):
        return dictionary.get(key)
    return None
