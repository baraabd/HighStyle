import { useQuery } from "@apollo/client";
import { orderMoney } from "@/utils/orderMoney";
import { Card, CardBody, Col, Media } from "reactstrap";
import { GET_DASHBOARD_CARDS } from "../../GraphQL/Queries/dashboardQueries";
import { Box, MessageSquare, Navigation, Users } from "react-feather";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const TopDashboardCards = () => {

  const { data: cardData, error } = useQuery<{ getAllCardDashboard: { earning: number; products: number; message: number; vendors: number } }>(GET_DASHBOARD_CARDS, { fetchPolicy: "network-only" });
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  if (error) return <p role="alert">{i18LangStatus === "ar" ? "تعذّر تحميل الإحصائيات" : "Metrics unavailable"}</p>;

  const TopDashboardCardsData = [
    {
      id: 1,
      type: t("earnings"),
      bgColor: "bg-warning",
      count: cardData?.getAllCardDashboard?.earning,
      icon: <Navigation className="font-warning" />,
    },
    {
      id: 2,
      type: t("products"),
      bgColor: "bg-secondary",
      icon: <Box className="font-secondary" />,
      count: cardData?.getAllCardDashboard?.products,
    },
    {
      id: 3,
      type: t("messages"),
      bgColor: "bg-primary",
      icon: <MessageSquare className="font-primary" />,
      count: cardData?.getAllCardDashboard?.message,
    },
    {
      id: 4,
      type: i18LangStatus === "ar" ? "التجار" : "Vendors",
      bgColor: "bg-danger",
      icon: <Users className="font-danger" />,
      count: cardData?.getAllCardDashboard?.vendors,
    },
  ];

  return (
    <>
      {TopDashboardCardsData.map((item, i) => (
        <Col key={i} xl="3 xl-50" md="6">
          <Card className=" o-hidden widget-cards">
            <CardBody className={item.bgColor}>
              <Media className="static-top-widget row">
                <div className="icons-widgets col-4">
                  <div className="align-self-center text-center">{item.icon}</div>
                </div>
                <Media body className="col-8">
                  <span className="m-0">{item.type}</span>
                  <h3 className="mb-0">
                    <bdi>{item.count == null ? "—" : item.id === 1 ? orderMoney({ finalTotal: item.count }, i18LangStatus) : item.count}</bdi>
                  </h3>
                </Media>
              </Media>
            </CardBody>
          </Card>
        </Col>
      ))}
    </>
  );
};

export default TopDashboardCards;
