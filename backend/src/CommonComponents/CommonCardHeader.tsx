const CommonCardHeader = ({ title }: { title: string }) => {
  return (
    <div className="card-header">
      <h5>{title}</h5>
    </div>
  );
};

export default CommonCardHeader;
