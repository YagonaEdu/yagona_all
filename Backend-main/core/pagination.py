from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    # Screens ask for whole lists (and follow `next`); 500 keeps that to one or two requests.
    max_page_size = 500
