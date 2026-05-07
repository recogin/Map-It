from login import do_login
from crawl import crawl_seminars

driver = do_login()
crawl_seminars(driver)