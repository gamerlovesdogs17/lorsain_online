export default function CivilSocietyLoading() {
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <div className="lr-card lr-card-pad space-y-3" aria-busy="true">
          <div className="lr-skeleton h-5 w-1/3" />
          <div className="lr-skeleton h-4 w-full" />
          <div className="lr-skeleton h-4 w-5/6" />
        </div>
      </div>
    </div>
  );
}
