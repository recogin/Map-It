from login import do_login
from crawl import crawl_seminars
#from parse import parse_events

driver = do_login()
crawl_seminars(driver)
driver.quit()

#parse_events()
